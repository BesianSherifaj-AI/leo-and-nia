// Offline behavioral checks. No models, browser services, user data or file I/O.
// Run from this folder's parent with node --test checks/independent.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, send, context, enqueue, halt, reset } from '../web/engine.js';

const actors = ['Leo', 'Nia'];
const other = name => name === 'Leo' ? 'Nia' : 'Leo';
const roundtrip = s => JSON.parse(JSON.stringify(s));
const brain = (s, name, channel) => JSON.stringify(context(s, name, channel));
const pose = p => [p.x, p.y, p.z, p.yaw, p.pitch, p.held];
function advance(s, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) tick(s, 1 / 60);
}
function move(s, name, ...actions) {
  enqueue(s, name, actions);
  advance(s, 3);
}
function assertFinite(s) {
  for (const [name, obj] of Object.entries({ ...s.people, ...s.items })) {
    for (const field of ['x','y','z']) assert.ok(Number.isFinite(obj[field]), name + '.' + field);
  }
}
function pickup(name, item = 'apple') {
  const s = createWorld();
  // Direct line of sight to a ground object. No change to skills or ownership.
  Object.assign(s.people[name], { x: 0, z: 1, yaw: 0, pitch: -0.55 });
  Object.assign(s.items[item], { x: 0, z: -1.1, y: item === 'apple' ? .11 : .035 });
  advance(s, .4);
  enqueue(s, name, [{ op: 'approach', target: item }, { op: 'take', target: item }]);
  advance(s, 6);
  assert.equal(s.people[name].held, item, name + ' must acquire visible floor ' + item);
  assert.ok(s.skills[name].take.ok >= 1);
  return s;
}

test('request text alone never acts as a motor command', () => {
  const s = createWorld();
  advance(s, .3);
  const before = actors.map(name => pose(s.people[name]));
  send(s, 'Room', 'Leo turn left, Nia walk 2 m, both grab the apple and draw a circle.');
  send(s, 'Leo', '{"op":"walk","amount":2}');
  advance(s, 4);
  assert.deepEqual(actors.map(name => pose(s.people[name])), before);
  assert.equal(s.lines.length, 0);
});

test('fresh worlds share no mutable state', () => {
  const a = createWorld(), b = createWorld();
  send(a, 'Leo', 'one-session-only');
  a.people.Leo.x += 1;
  assert.notEqual(a.people.Leo.x, b.people.Leo.x);
  assert.ok(!JSON.stringify(b).includes('one-session-only'));
});

test('walking into the closed side of the shell stops at the boundary', () => {
  const s = createWorld(), p = s.people.Leo;
  // At z 1.2 the fabricator now stops a body before it reaches the wall.
  Object.assign(p, {x: 5.6, z: 0, yaw: Math.PI / 2});
  move(s, 'Leo', {op: 'walk', amount: 2});
  assert.ok(p.x > 5.6 && Math.hypot(p.x, p.z) <= 6.78);
  assertFinite(s);
});

test('a release voids an offer before the recipient accepts it', () => {
  const s = pickup('Nia');
  const p = s.people.Nia, q = s.people.Leo;
  Object.assign(q, { x: p.x, z: p.z - 1.2, yaw: Math.PI });
  move(s, 'Nia', { op: 'give', target: 'Leo' });
  assert.equal(p.held, 'apple');
  move(s, 'Nia', { op: 'drop' });
  move(s, 'Leo', { op: 'accept', target: 'Nia' });
  assert.ok(!p.held && !q.held);
  assert.ok(s.items.apple.y < .2);
  assertFinite(s);
});

for (const name of actors) {
  const peer = other(name);
  test(name + ' routes tied messages by ID and keeps the other private stream separate', () => {
    const s = createWorld();
    const older = send(s, name, 'earlier-A1');
    const newer = send(s, name, 'newer-B2');
    const theirs = send(s, peer, 'theirs-C3');
    const room = send(s, 'Room', 'public-D4');
    const ids = [older, newer, theirs, room].map(m => m.id);
    assert.ok(ids.every(id => id != null));
    assert.equal(new Set(ids).size, ids.length);
    // No tick between sends. Rehydrate before inspecting or reading history.
    const saved = roundtrip(s);
    assert.equal(saved.chat.find(m => m.id === newer.id).text, 'newer-B2');
    assert.match(brain(saved, name, name), /newer-B2/);
    assert.doesNotMatch(brain(saved, name, name), /theirs-C3/);
    assert.doesNotMatch(brain(saved, peer, peer), /earlier-A1|newer-B2/);
    for (const agent of actors) {
      const publicInput = brain(saved, agent, 'Room');
      assert.match(publicInput, /public-D4/);
      assert.doesNotMatch(publicInput, /earlier-A1|newer-B2|theirs-C3/);
    }
  });
  test(name + ' preserves private evidence past 12 room messages before first read', () => {
    const s = createWorld();
    const msg = send(s, name, 'never-seen-' + name);
    for (let i = 0; i < 20; i++) send(s, 'Room', 'public #' + i);
    const restored = roundtrip(s);
    assert.equal(restored.chat.find(m => m.id === msg.id).text, msg.text);
    assert.ok(brain(restored, name, name).includes(msg.text));
    assert.ok(!brain(restored, peer, peer).includes(msg.text));
    assert.ok(!brain(restored, name, 'Room').includes(msg.text));
  });
  test(name + ' halt interrupts an active move and discards follow-up actions', () => {
    const s = createWorld();
    const p = s.people[name];
    Object.assign(p, {x: 0, z: 1, yaw: 0});
    enqueue(s, name, [{ op: 'walk', amount: 2 }, { op: 'turn', amount: 90 }]);
    advance(s, .35);
    assert.ok(p.z < .99 && p.z > -1, 'walk must progress over time');
    halt(s, name);
    const halted = pose(p);
    advance(s, 4);
    assert.deepEqual(pose(s.people[name]), halted);
  });
  test(name + ' cannot grab from across the room or mark without a tool', () => {
    const s = createWorld();
    Object.assign(s.items.apple, { x: 0, y: .11, z: -3 });
    Object.assign(s.people[name], { x: 0, z: 1 });
    move(s, name, { op: 'take', target: 'apple' });
    assert.ok(!s.people[name].held);
    assert.ok(s.skills[name].take.fail > 0);
    move(s, name, { op: 'draw', points: [[.1, .1], [.5, .8]] });
    assert.equal(s.lines.length, 0);
    assertFinite(s);
  });
  test(name + ' carries a pen through a turn, save and reload until explicit release', () => {
    const s = pickup(name, 'pen');
    move(s, name, { op: 'turn', amount: 90 });
    const restored = roundtrip(s);
    advance(restored, 5);
    assert.equal(restored.people[name].held, 'pen');
    assert.ok(Math.hypot(...['x','y','z'].map(k => restored.people[name].hand[k] - restored.items.pen[k])) < .3);
    move(restored, name, { op: 'drop' });
    assert.ok(!restored.people[name].held);
    assert.ok(restored.items.pen.y < .2);
    assertFinite(restored);
  });
  test(name + ' offers without forcing acceptance, then transfers exactly once', () => {
    const s = pickup(name);
    const p = s.people[name], q = s.people[peer];
    Object.assign(q, { x: p.x, z: p.z - 1.2, yaw: Math.PI });
    move(s, name, { op: 'give', target: peer });
    assert.equal(p.held, 'apple');
    assert.ok(!q.held);
    move(s, peer, { op: 'accept', target: name });
    assert.ok(!p.held);
    assert.equal(q.held, 'apple');
    move(s, name, { op: 'take', target: 'apple' });
    assert.ok(!p.held);
    assert.equal(q.held, 'apple');
    assertFinite(s);
  });
}

test('each reset only removes its own data', () => {
  const s = pickup('Leo');
  const msg = send(s, 'Leo', 'preserved-note');
  const memory = () => brain(s, 'Leo', 'Leo').includes(msg.text);
  reset(s, 'Environment');
  assert.ok(!s.people.Leo.held);
  assert.ok(memory());
  assert.ok(s.skills.Leo.take.ok >= 1);
  reset(s, 'Minds');
  assert.ok(!memory());
  assert.ok(s.skills.Leo.take.ok >= 1);
  send(s, 'Leo', msg.text);
  reset(s, 'Skills');
  assert.ok(memory());
  assert.ok(!s.skills.Leo.take?.ok);
  reset(s, 'Everything');
  assert.ok(!memory());
  assert.ok(!s.skills.Leo.take?.ok);
  assert.ok(!s.people.Leo.held);
  assertFinite(s);
});
