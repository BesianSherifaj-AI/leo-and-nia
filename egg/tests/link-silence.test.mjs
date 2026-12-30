import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {run} = require('../loaded_session.cjs');
const handle = {key: 'model-key', ident: 'model-id', instanceReference: 'ref-1', vision: false, context: 8192};
const info = {instanceReference: handle.instanceReference, identifier: handle.ident, modelKey: handle.key,
  vision: false, contextLength: handle.context};
const stats = {stopReason: 'eosFound', predictedTokensCount: 4, promptTokensCount: 3};
class Chat { static empty() { return new Chat(); } append() {} }
function setup(respond) {
  const model = {...info, specifier: {type: 'instanceReference', instanceReference: handle.instanceReference}, respond};
  return {LMStudioClient: class { constructor() { this.llm = {listLoaded: async () => [model]};
    this.files = {prepareImageBase64: async () => ({})}; } }, Chat};
}
const request = {op: 'generate', instance: handle, payload: {model: handle.ident, stream: false, max_tokens: 32,
  temperature: 0, messages: [{role: 'user', content: 'hello'}]}};
const signal = {throwIfAborted() {}};
const limits = {first: 60, gap: 40};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const result = content => ({modelInfo: info, stats, nonReasoningContent: content});

test('keeps a long answer alive while fragments arrive', async () => {
  const reply = await run(request, setup(async (_chat, opts) => {
    for (const part of ['a', 'b', 'c', 'd']) { await delay(25); opts.onPredictionFragment(part); }
    return result('abcd');
  }), signal, limits);
  assert.equal(reply.choices[0].message.content, 'abcd');
});

test('silence before first token and after a token returns no partial answer', async () => {
  assert.deepEqual(await run(request, setup(() => new Promise(() => {})), signal, limits),
    {instance: handle, turnError: 'silent'});
  assert.deepEqual(await run(request, setup(async (_chat, opts) => {
    opts.onFirstToken('x'); return new Promise(() => {});
  }), signal, limits), {instance: handle, turnError: 'silent'});
});

test('progress before first token renews the first-token window', async () => {
  const reply = await run(request, setup(async (_chat, opts) => {
    await delay(38); opts.onPromptProcessingProgress();
    await delay(38); opts.onFirstToken('x'); return result('kept');
  }), signal, limits);
  assert.equal(reply.choices[0].message.content, 'kept');
});

// Two answers of the recorded play test, second by second, with the helper's real limits.
// On the released game both were cut (at 150 s and at 75 s) while text was still arriving.
async function replay(first, seconds, end) {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    let live, finish;
    const reply = run(request, setup((_chat, opts) => { live = opts; return new Promise(resolve => { finish = resolve; }); }), signal);
    const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
    while (!live) await new Promise(setImmediate);
    mock.timers.tick(first * 1000); live.onFirstToken();
    for (let ms = 0; ms < seconds * 1000; ms += 65) { mock.timers.tick(65); live.onPredictionFragment({content: 'x'}); }
    await settle(); finish(end);
    return await reply;
  } finally { mock.timers.reset(); }
}

test('recorded request 1-26: a run-away answer goes on for 170 s and ends at its length limit', async () => {
  const reply = await replay(7, 170, {...result('add ring ring on ring'), stats: {...stats, stopReason: 'maxPredictedTokensReached'}});
  assert.deepEqual(reply, {instance: handle, turnError: 'limit'});
});

test('recorded request 1-163: an ordinary drawing that needs 110 s arrives whole', async () => {
  const reply = await replay(5, 110, result('whole drawing'));
  assert.equal(reply.choices[0].message.content, 'whole drawing');
});

test('a late rejection after cancellation is handled and watchdogs are cleared', async () => {
  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.on('unhandledRejection', onUnhandled);
  try {
    const reply = await run(request, setup(async (_chat, opts) => {
      opts.onFirstToken('x');
      const pending = new Promise((_resolve, reject) => setTimeout(() => reject(Error('cancelled')), 90));
      pending.cancel = () => {};
      return pending;
    }), signal, limits);
    assert.deepEqual(reply, {instance: handle, turnError: 'silent'});
    await delay(60);
    assert.equal(unhandled, false);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('uses only the existing loaded-model calls', async () => {
  const model = {...info, specifier: {type: 'instanceReference', instanceReference: handle.instanceReference},
    respond: async () => result('safe')};
  const llm = new Proxy({listLoaded: async () => [model], createDomainSpecificModel: undefined}, {
    get(target, key) { if (key in target) return target[key]; throw Error(`unexpected llm property ${String(key)}`); },
    set(target, key, value) { if (key !== 'createDomainSpecificModel') throw Error('unexpected llm write'); target[key] = value; return true; }
  });
  const client = new Proxy({llm, files: {prepareImageBase64: async () => ({})}}, {
    get(target, key) { if (key in target) return target[key]; throw Error(`unexpected client property ${String(key)}`); }
  });
  class SafeChat extends Chat {}
  assert.equal((await run(request, {LMStudioClient: class { constructor() { return client; } }, Chat: SafeChat}, signal)).model, handle.ident);
  const source = require('node:fs').readFileSync(require.resolve('../loaded_session.cjs'), 'utf8');
  assert.equal(/\.(?:load|unload|model)\s*\(/.test(source), false);
});

for (const [name, late] of [['never', null], ['too late', 90]]) test('a list of models that is answered ' + name + ' ends the turn and starts nothing', async () => {
  let asked = 0, answer;
  const sdk = setup(() => { asked++; return new Promise(() => {}); });
  const model = (await new sdk.LMStudioClient().llm.listLoaded())[0];
  sdk.LMStudioClient = class { constructor() { this.llm = {listLoaded: () => new Promise(resolve => { answer = () => resolve([model]); })};
    this.files = {prepareImageBase64: async () => { asked++; return {}; }}; } };
  const reply = await Promise.race([run(request, sdk, signal, {list: 50, first: 5000, gap: 5000}), delay(1500)]);
  assert.deepEqual(reply, {instance: handle, turnError: 'silent'});
  if (late) { answer(); await delay(late); }
  assert.equal(asked, 0);
});

test('a picture that is never taken ends the turn and starts nothing', async () => {
  let asked = 0, taken;
  const sees = {...handle, vision: true}, sdk = setup(() => { asked++; return result('late'); });
  const seeing = {...info, vision: true, specifier: {type: 'instanceReference', instanceReference: handle.instanceReference},
    respond: () => { asked++; return result('late'); }};
  sdk.LMStudioClient = class { constructor() { this.llm = {listLoaded: async () => [seeing]};
    this.files = {prepareImageBase64: () => new Promise(resolve => { taken = resolve; })}; } };
  const url = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 224, 0, 0, 0, 255, 217]).toString('base64');
  const picture = {...request, instance: sees, payload: {...request.payload,
    messages: [{role: 'user', content: [{type: 'image_url', image_url: {url}}, {type: 'text', text: 'look'}]}]}};
  const reply = await Promise.race([run(picture, sdk, signal, {list: 5000, first: 50, gap: 5000}), delay(1500)]);
  assert.deepEqual(reply, {instance: sees, turnError: 'silent'});
  assert.ok(taken, 'the picture was offered');
  taken({}); await delay(20);
  assert.equal(asked, 0);
});
