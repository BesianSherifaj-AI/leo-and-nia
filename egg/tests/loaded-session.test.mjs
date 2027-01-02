import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {run} = require('../loaded_session.cjs');
const handle = {key: 'model-key', ident: 'model-id', instanceReference: 'ref-1', vision: false, context: 8192};
const payload = structured => ({model: handle.ident, stream: false, max_tokens: 64, temperature: 0,
  messages: [{role: 'user', content: 'question'}], ...(structured ? {response_format: {
    type: 'json_schema', json_schema: {schema: {type: 'object'}}}} : {})});
class Chat {
  static empty() { return new Chat(); }
  append(row) { this.rows ??= []; this.rows.push(row); }
}
function sdk({models, respond} = {}) {
  const model = {identifier: handle.ident, modelKey: handle.key, instanceReference: handle.instanceReference,
    vision: handle.vision, contextLength: handle.context,
    specifier: {type: 'instanceReference', instanceReference: handle.instanceReference},
    respond: respond ?? (async () => ({modelInfo: info(), stats: stats(), nonReasoningContent: 'hello'}))};
  return {LMStudioClient: class { constructor() { this.llm = {listLoaded: async () => models ?? [model]};
    this.files = {prepareImageBase64: async () => ({})}; } }, Chat};
}
const info = updates => ({instanceReference: handle.instanceReference, identifier: handle.ident,
  modelKey: handle.key, vision: handle.vision, contextLength: handle.context, ...updates});
const stats = updates => ({stopReason: 'eosFound', predictedTokensCount: 3, promptTokensCount: 4, ...updates});
const signal = {throwIfAborted() {}};
const generate = (sdkValue, structured = false) => run({op: 'generate', instance: handle, payload: payload(structured)}, sdkValue, signal);

test('bounded free-text steps can disable hidden thinking without changing ordinary free text', async () => {
  const seen = [];
  const fake = sdk({respond: async (_, opts) => {
    seen.push([opts.enableThinking, opts.maxTokens, opts.structured]);
    return {modelInfo: info(), stats: stats(), nonReasoningContent: 'A note.'};
  }});
  await generate(fake);
  await run({op: 'generate', instance: handle, payload: {...payload(false), reasoning_effort: 'none'}}, fake, signal);
  assert.deepEqual(seen, [[undefined, 64, undefined], [false, 64, undefined]]);
});

test('limits are turn errors for free text and structured answers, without partial text', async () => {
  for (const stopReason of ['maxPredictedTokensReached', 'contextLengthReached']) {
    for (const structured of [false, true]) {
      const reply = await generate(sdk({respond: async () => ({modelInfo: info(), stats: stats({stopReason}),
        nonReasoningContent: 'partial secret text'})}), structured);
      assert.deepEqual(reply, {instance: handle, turnError: 'limit'});
      assert.equal(JSON.stringify(reply).includes('partial secret text'), false);
    }
  }
});

test('blank answers are empty errors, malformed structured JSON is invalid', async () => {
  for (const structured of [false, true]) {
    assert.deepEqual(await generate(sdk({respond: async () => ({modelInfo: info(), stats: stats(), nonReasoningContent: '  \n'})}), structured),
      {instance: handle, turnError: 'empty'});
  }
  assert.deepEqual(await generate(sdk({respond: async () => ({modelInfo: info(), stats: stats(), nonReasoningContent: '{bad'})}), true),
    {instance: handle, turnError: 'invalid'});
});

test('normal free text and structured replies are returned', async () => {
  for (const [structured, content] of [[false, 'hello'], [true, '{"ok":true}']]) {
    const reply = await generate(sdk({respond: async () => ({modelInfo: info(), stats: stats(), nonReasoningContent: content})}), structured);
    assert.equal(reply.model, handle.ident);
    assert.equal(reply.choices[0].message.content, content);
  }
});

test('missing modelInfo context length is accepted for free text and structured replies', async () => {
  for (const [structured, content] of [[false, 'hello'], [true, '{"ok":true}']]) {
    const reply = await generate(sdk({respond: async () => ({modelInfo: info({contextLength: undefined}),
      stats: stats(), nonReasoningContent: content})}), structured);
    assert.equal(reply.model, handle.ident);
    assert.equal(reply.choices[0].message.content, content);
  }
});

test('model identity changes return changed before prediction and before answer errors', async () => {
  let called = false;
  const absent = sdk({models: []});
  assert.deepEqual(await generate(absent), {turnError: 'changed'});
  const changedRefModel = {identifier: handle.ident, modelKey: handle.key, instanceReference: 'other', vision: false,
    contextLength: handle.context, specifier: {type: 'instanceReference', instanceReference: 'other'},
    respond: async () => { called = true; }};
  assert.deepEqual(await generate(sdk({models: [changedRefModel]})), {turnError: 'changed'});
  assert.equal(called, false);
  let checks = 0;
  const drifting = {identifier: handle.ident, modelKey: handle.key, instanceReference: handle.instanceReference,
    vision: handle.vision, contextLength: handle.context,
    get specifier() { checks++; return {type: 'instanceReference', instanceReference: checks <= 1 ? handle.instanceReference : 'other'}; },
    respond: async () => { called = true; }};
  called = false;
  assert.deepEqual(await generate(sdk({models: [drifting]})), {turnError: 'changed'});
  assert.equal(called, false);
  for (const [field, value] of [['instanceReference', 'other'], ['identifier', 'other'], ['modelKey', 'other'],
    ['vision', true], ['contextLength', 4096]]) {
    const reply = await generate(sdk({respond: async () => ({modelInfo: info({[field]: value}),
      stats: stats({stopReason: 'maxPredictedTokensReached'}), nonReasoningContent: 'partial'})}));
    assert.deepEqual(reply, {turnError: 'changed'}, field);
  }
  for (const updates of [{usedDraftModelKey: 'draft'}, {stopReason: 'modelUnloaded'}]) {
    assert.deepEqual(await generate(sdk({respond: async () => ({modelInfo: info(), stats: stats(updates), nonReasoningContent: 'partial'})})),
      {turnError: 'changed'});
  }
});

test('SDK errors, unknown stops, and missing model identity throw', async () => {
  for (const result of [
    {modelInfo: info(), error: 'bad', stats: stats(), nonReasoningContent: 'hi'},
    {modelInfo: info(), stats: stats({stopReason: 'unknown'}), nonReasoningContent: 'hi'},
    {stats: stats({stopReason: 'modelUnloaded'}), nonReasoningContent: 'hi'},
  ]) await assert.rejects(generate(sdk({respond: async () => result})));
});

async function limited(kind, content, stopReason = 'maxPredictedTokensReached') {
  const body = {...payload(kind === 'stroke'), recover_kind: kind, max_tokens: 256};
  return run({op: 'generate', instance: handle, payload: body}, sdk({respond: async (_, opts) => {
    assert.equal(opts.enableThinking, false);
    assert.equal(opts.maxTokens, kind === 'deepthink' ? 384 : 256);
    return {modelInfo: info(), stats: stats({stopReason}), nonReasoningContent: content};
  }}), signal);
}

test('limited local thoughts keep complete sentences only', async () => {
  const reply = await limited('deepthink', 'One fact. Next 3.14 and');
  assert.equal(reply.choices[0].message.content, 'One fact.');
  for (const text of ['unfinished', '<think>Hidden.', '']) {
    assert.equal((await limited('deepthink', text)).turnError, 'limit');
  }
});

test('limited strokes keep explicit decisions and complete marks without rewriting keys', async () => {
  const full = '{"then":"keep going","strokes":[{"d":"M1 2L3 4"}]}';
  for (const end of [0, 1, 2]) {
    const reply = await limited('stroke', full.slice(0, full.length - end), 'contextLengthReached');
    assert.equal(reply.choices[0].message.content, full);
  }
  for (const text of [full.slice(0, -3), full.slice(0, -5), '{"strokes":[{"d":"undo"}]', full + ' garbage']) {
    assert.equal((await limited('stroke', text)).turnError, 'limit');
  }
});
