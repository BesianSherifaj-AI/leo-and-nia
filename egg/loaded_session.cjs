'use strict';

// One private client per turn. No shared transcript, model cache, or output pipe.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const NODE = 'AppData/Local/Programs/RION-Toolchains/Node/24.19.0/node-v24.19.0-win-x64/node.exe';
const ENTRY = '.lmstudio/extensions/plugins/lmstudio/rag-v1/node_modules/@lmstudio/sdk/dist/index.cjs';
const SHA256 = '9bcdf663d8b584b1549b44008589b022cd6282870bc43e236d83979fbeef7d69';
const MAX_INPUT = 25_000_000, MAX_OUTPUT = 512_000;

function check(ok) {
  if (!ok) throw Error('Unavailable');
}

function sdk() {
  check(process.platform === 'win32');
  // Python omits profile overrides. Require the OS home and running executable
  // to agree before looking up the pinned SDK.
  check(process.env.USERPROFILE === undefined && process.env.HOME === undefined);
  const home = require('node:os').homedir();
  check(/^[a-z]:\\[^\\]/i.test(home) && path.normalize(home) === home);
  check(path.join(home, NODE).toLowerCase() === process.execPath.toLowerCase());
  const entry = path.join(home, ENTRY);
  const pkg = path.resolve(path.dirname(entry), '../package.json');
  for (let dir = path.dirname(entry); dir !== home; dir = path.dirname(dir)) {
    check(dir.length > home.length && !fs.lstatSync(dir).isSymbolicLink());
  }
  for (const file of [entry, pkg]) {
    check(fs.realpathSync.native(file).toLowerCase() === file.toLowerCase());
  }
  const info = JSON.parse(fs.readFileSync(pkg, 'utf8'));
  check(info.name === '@lmstudio/sdk' && info.version === '1.5.0');
  check(createHash('sha256').update(fs.readFileSync(entry)).digest('hex') === SHA256);
  return require(entry);
}

const validName = x => typeof x === 'string' && /^[\p{L}\p{N}_@+.\-][\p{L}\p{N}_@+. /\-]{0,199}$/u.test(x)
  && x === x.trim() && !x.includes('..') && !x.includes('//');

// internalPredict sends this exact specifier in the pinned SDK.
const specific = (model, ref) => model.specifier?.type === 'instanceReference'
  && model.specifier.instanceReference === ref && model.instanceReference === ref;

async function loaded(llm) {
  // SDK 1.5.0 receives contextLength in listLoaded but drops it in the LLM
  // constructor. Capture it at that boundary without another RPC or handle lookup.
  const lengths = new WeakMap();
  const make = llm.createDomainSpecificModel;
  if (make) {
    llm.createDomainSpecificModel = function(port, info, ...rest) {
      const model = make.call(this, port, info, ...rest);
      lengths.set(model, info.contextLength);
      return model;
    };
  }
  const models = await llm.listLoaded();
  const rows = [], ids = new Map(), refs = new Map();
  for (const model of models) {
    const id = model.identifier.toLowerCase(), ref = model.instanceReference;
    ids.set(id, (ids.get(id) ?? 0) + 1);
    refs.set(ref, (refs.get(ref) ?? 0) + 1);
  }
  for (const model of models) {
    const {identifier: ident, modelKey: key, instanceReference: ref, vision} = model;
    const context = lengths.get(model) ?? model.contextLength;
    if (typeof vision !== 'boolean' || !validName(ident) || !validName(key) || ident.startsWith('leo-and-nia')
        || typeof ref !== 'string' || !ref.trim() || ref.length > 1024
        || !Number.isInteger(context) || context < 2048 || context > 16_777_216) continue;
    if (!specific(model, ref) || ids.get(ident.toLowerCase()) !== 1 || refs.get(ref) !== 1) continue;
    rows.push({model, handle: {key, ident, instanceReference: ref, vision, context}});
  }
  check(rows.length <= 128);
  return rows;
}

// Only SDK final text is eligible. Preserve the raw keys for Python's strict checks.
function recoverLimit(kind, structured, text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_OUTPUT || /<\/?think/i.test(text)) return '';
  if (kind === 'deepthink' && !structured) {
    const ends = text.matchAll(/[.!?](?=\s|$)/gu);
    let end = 0;
    for (const match of ends) end = match.index + 1;
    return text.slice(0, end).trim();
  }
  if (kind === 'stroke' && structured) {
    // Never complete a scalar, an individual mark or the resident's choice.
    for (const suffix of ['', '}', ']}']) {
      if (suffix && !/[}"\]]\s*$/u.test(text)) continue;
      try {
        const row = JSON.parse(text + suffix);
        if (Array.isArray(row?.strokes) && row.strokes.length && typeof row.then === 'string') return text + suffix;
      } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    }
  }
  return '';
}

function options(payload, signal) {
  const {max_tokens: maxTokens, temperature, response_format: format} = payload;
  check(payload.stream === false && Number.isInteger(maxTokens) && maxTokens > 0 && maxTokens <= 4096);
  check(Number.isFinite(temperature) && temperature >= 0 && temperature <= 2);
  const opts = {signal, maxTokens, temperature, draftModel: '', contextOverflowPolicy: 'stopAtLimit'};
  if (payload.reasoning_effort === 'none') opts.enableThinking = false;
  if (payload.recover_kind === 'deepthink') {
    // Reserve the local prediction for visible notes, including single-pass thoughts.
    opts.enableThinking = false;
    opts.maxTokens = Math.max(384, maxTokens);
  }
  if (format !== undefined) {
    let schema = format?.json_schema?.schema;
    // togetherReply is an object union. Add only the redundant decoder hint.
    if (Array.isArray(schema?.anyOf) && schema.anyOf.length && !Object.hasOwn(schema, 'type')
        && schema.anyOf.every(branch => branch?.type === 'object')) {
      schema = {type: 'object', ...schema};
    }
    check(format?.type === 'json_schema' && schema?.type === 'object');
    opts.enableThinking = false;
    opts.structured = {type: 'json', jsonSchema: schema};
  }
  return opts;
}

function message({role, content}) {
  check(['system', 'assistant', 'user'].includes(role));
  if (typeof content === 'string') return {role, content, frames: []};
  check(Array.isArray(content) && content.length > 0);
  const frames = [], text = [];
  for (const part of content) {
    if (part.type === 'text') {
      check(typeof part.text === 'string');
      text.push(part.text);
    } else {
      const url = part.image_url?.url, prefix = 'data:image/jpeg;base64,';
      check(role === 'user' && part.type === 'image_url' && typeof url === 'string' && url.startsWith(prefix));
      const raw = url.slice(prefix.length);
      check(raw.length <= 2_000_000 && raw.startsWith('/9j/'));
      const bytes = Buffer.from(raw, 'base64');
      check(bytes.toString('base64') === raw && bytes.at(-2) === 255 && bytes.at(-1) === 217);
      frames.push(raw);
    }
  }
  return {role, content: text.join('\n'), frames};
}

async function run({op, instance, payload}, {LMStudioClient, Chat}, signal, limits = {list: 20_000, first: 75_000, gap: 30_000}) {
  signal.throwIfAborted();
  const client = new LMStudioClient({baseUrl: 'ws://127.0.0.1:1234'});
  if (op === 'list') return (await loaded(client.llm)).map(row => row.handle);
  check(op === 'generate' && payload.model === instance.ident && typeof instance.vision === 'boolean');
  let timer, prediction, seen = false, done;
  const silent = new Promise(resolve => { done = resolve; });
  const arm = ms => {
    clearTimeout(timer);
    timer = setTimeout(() => done(true), ms);
  };
  const alive = () => { arm(seen ? limits.gap : limits.first); };
  try {
    arm(limits.list ?? limits.first);
    const listing = Promise.resolve().then(() => loaded(client.llm));
    listing.catch(() => {});
    const listed = await Promise.race([listing.then(rows => ({rows})), silent.then(() => ({silent: true}))]);
    if (listed.silent) return {instance, turnError: 'silent'};
    const rows = listed.rows;
    signal.throwIfAborted();
    arm(limits.first);
    const matches = rows.filter(({handle}) => Object.keys(handle).every(k => handle[k] === instance[k]));
    if (matches.length !== 1) return {turnError: 'changed'};
    const {model, handle} = matches[0];
    const opts = options(payload, signal);
    const chat = Chat.empty();
    check(Array.isArray(payload.messages) && payload.messages.length > 0);
    const messages = payload.messages.map(message);
    if (!instance.vision) check(messages.every(row => row.frames.length === 0));
    for (const {role, content, frames} of messages) {
      const images = [];
      for (const raw of frames) {
        signal.throwIfAborted();
        const preparing = Promise.resolve().then(() => client.files.prepareImageBase64('frame.jpg', raw));
        preparing.catch(() => {});
        const prepared = await Promise.race([preparing.then(image => ({image})), silent.then(() => ({silent: true}))]);
        if (prepared.silent) return {instance, turnError: 'silent'};
        images.push(prepared.image);
      }
      chat.append({role, content, images});
    }
    signal.throwIfAborted();
    // listLoaded returns a specific LLM. Never resolve by name after image preparation.
    if (!(specific(model, handle.instanceReference) && model.vision === handle.vision &&
          model.identifier === handle.ident && model.modelKey === handle.key)) return {turnError: 'changed'};
    arm(limits.first);
    opts.onPromptProcessingProgress = alive;
    opts.onFirstToken = () => { seen = true; alive(); };
    opts.onPredictionFragment = () => { seen = true; alive(); };
    prediction = model.respond(chat, opts);
    const pending = Promise.resolve(prediction);
    // Attach rejection handling before racing: a cancelled SDK prediction may reject after this helper returns.
    pending.catch(() => {});
    const outcome = await Promise.race([pending.then(value => ({value})), silent.then(() => ({silent: true}))]);
    if (outcome.silent) {
      try { prediction?.cancel?.(); } catch {}
      let waitTimer;
      await Promise.race([pending.catch(() => {}), new Promise(resolve => { waitTimer = setTimeout(resolve, 50); })]);
      clearTimeout(waitTimer);
      return {instance: handle, turnError: 'silent'};
    }
    const result = outcome.value;
    signal.throwIfAborted();
    const {modelInfo: info, stats} = result;
    let content = result.nonReasoningContent;
    check(info);
    if (info.instanceReference !== handle.instanceReference || info.identifier !== handle.ident ||
        info.modelKey !== handle.key || info.vision !== handle.vision ||
        info.contextLength !== undefined && info.contextLength !== handle.context ||
        stats.usedDraftModelKey || stats.stopReason === 'modelUnloaded') return {turnError: 'changed'};
    check(!result.error && !stats.error);
    if (['maxPredictedTokensReached', 'contextLengthReached'].includes(stats.stopReason)) {
      content = recoverLimit(payload.recover_kind, opts.structured, content);
      if (!content) return {instance: handle, turnError: 'limit'};
    } else check(['eosFound', 'stopStringFound'].includes(stats.stopReason));
    check(typeof content === 'string' && Buffer.byteLength(content) <= MAX_OUTPUT);
    if (!content.trim()) return {instance: handle, turnError: 'empty'};
    if (opts.structured) {
      let value;
      try { value = JSON.parse(content); }
      catch (error) { if (!(error instanceof SyntaxError)) throw error; }
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return {instance: handle, turnError: 'invalid'};
      }
    }
    // Keep the original string for Egg's strict duplicate-key and full schema checks.
    return {model: handle.ident, choices: [{finish_reason: 'stop', message: {role: 'assistant', content}}],
      usage: {completion_tokens: stats.predictedTokensCount, prompt_tokens: stats.promptTokensCount}};
  } finally {
    clearTimeout(timer);
  }
}

function main(loadSdk) {
  // The only stdout write is a single bounded JSON reply. Do not expose SDK diagnostics.
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = process.stderr.write = () => true;
  const controller = new AbortController();
  let started = false, size = 0, chunks = [];
  const fail = () => process.exit(1);
  function cancel() {
    controller.abort();
    setTimeout(fail, 50);
  }
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  process.stdin.on('end', cancel).on('error', cancel).on('data', chunk => {
    if (started || (size += chunk.length) > MAX_INPUT) return cancel();
    chunks.push(chunk);
    if (chunk.at(-1) !== 10) return;
    started = true;
    const request = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    chunks = [];
    check(Number.isInteger(request.ms) && request.ms > 0 && request.ms <= 300_000);
    setTimeout(cancel, request.ms);
    run(request, loadSdk(), controller.signal).then(reply => {
      controller.signal.throwIfAborted();
      const output = JSON.stringify(reply);
      check(Buffer.byteLength(output) <= MAX_OUTPUT);
      write(output, () => process.exit(0));
    }).catch(fail);
  });
}

if (require.main === module) main(sdk);
module.exports = {main, run};
