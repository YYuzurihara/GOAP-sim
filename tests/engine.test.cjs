const test = require('node:test');
const assert = require('node:assert/strict');
require('../engine.js');
const { create } = globalThis.DeliveryEngine;

function apply(game, ...commands) {
  for (const args of commands) assert.equal(game.intervene(...args), '');
}

function checkDelivery(game) {
  game.update(180);
  assert.equal(game.status, 'done');
  assert.deepEqual(game.pos, { x: 26, y: 7 });
  assert.equal(game.carrying, false);
  assert.equal(game.cargo, null);
  assert.deepEqual(game.plan, []);
  const end = game.time;
  game.update(100);
  assert.equal(game.time, end);
}

const route = g => g.plan.map(s => s.label);
const cost = g => g.plan.reduce((sum, step) => sum + step.cost, 0);

test('the original route runs identically for large and small updates', () => {
  const g = create();
  assert.deepEqual(route(g), ['倉庫へ移動', '物資を積む', '橋を渡る', '拠点へ移動', '物資を届ける']);
  assert.equal(cost(g), 34);
  assert.deepEqual(g.compareRoutes(), { bridge: 34, ford: 48 });
  const other = create();
  checkDelivery(g);
  for (let i = 0; i < 2000 && other.status === 'active'; i++) other.update(1 / 60);
  assert.equal(other.status, 'done');
  assert.ok(Math.abs(other.time - g.time) < 1e-8);
  assert.deepEqual(other.events.map(e => e.text), g.events.map(e => e.text));
  assert.equal(other.replans, 0);
});

test('cost search selects repair or the ford according to conditions', () => {
  const g = create();
  apply(g, ['bridge']);
  assert.equal(cost(g), 47);
  assert.deepEqual(g.compareRoutes(), { bridge: 47, ford: 48 });
  assert.ok(route(g).includes('木材を集める'));
  assert.ok(route(g).includes('橋を修理する'));
  checkDelivery(g);
  assert.equal(g.bridge, true);
  assert.equal(g.wood, false);

  for (const obstacle of [['block', 11, 6], ['cargo', 11, 16]]) {
    const other = create();
    apply(other, ['bridge'], obstacle);
    assert.ok(route(other).includes('浅瀬を渡る'));
    checkDelivery(other);
    assert.equal(other.bridge, false);
  }
});

test('the same disruption after passing the wood shortcut favors the ford', () => {
  const g = create();
  g.update(11);
  assert.ok(g.pos.x > 11 && g.pos.x < 13);
  apply(g, ['bridge']);
  assert.ok(route(g).includes('浅瀬を渡る'));
  const comparison = g.compareRoutes();
  assert.ok(comparison.ford < comparison.bridge);
  checkDelivery(g);
  assert.equal(g.bridge, false);
});

test('a broken bridge mid-crossing leaves the courier safely on a bank', () => {
  for (const [x, expected] of [[14.2, 13], [16.2, 18]]) {
    const g = create();
    g.update((5 + x - 5 + 1) / 1.45 + 2);
    assert.ok(Math.abs(g.pos.x - x) < 1e-8);
    apply(g, ['bridge']);
    assert.deepEqual(g.pos, { x: expected, y: 10 });
    assert.equal(g.carrying, true);
    checkDelivery(g);
  }
});

test('a disconnected road waits until the player clears it', () => {
  const g = create();
  g.update(0.4);
  const position = { ...g.pos };
  apply(g, ['block', 5, 12]);
  assert.equal(g.status, 'waiting');
  assert.deepEqual(g.plan, []);
  g.update(5);
  assert.deepEqual(g.pos, position);
  apply(g, ['block']);
  assert.equal(g.replans, 2);
  assert.deepEqual(g.plan[0].path[0], position);
  checkDelivery(g);
});

test('a short detour beats fighting, while a chokepoint requires combat', () => {
  const g = create();
  apply(g, ['enemy', 13, 10]);
  assert.ok(route(g).includes('浅瀬を渡る'));
  assert.ok(!g.plan.some(s => s.kind === 'fight'));
  apply(g, ['block', 11, 15]);
  assert.ok(g.plan.some(s => s.kind === 'fight'));
  checkDelivery(g);
  assert.equal(g.enemy, null);
});

test('relocation can interrupt the final delivery, even on the other bank', () => {
  const g = create();
  g.update(24);
  assert.equal(g.plan[0].kind, 'deliver');
  apply(g, ['cargo', 5, 9]);
  assert.equal(g.carrying, false);
  assert.equal(g.progress, 0);
  assert.equal(route(g).filter(label => label === '橋を渡る').length, 2);
  checkDelivery(g);
});

test('illegal actions and interventions after delivery are non-mutating', () => {
  const g = create();
  for (const args of [['enemy', 11, 5], ['block', 5, 14], ['block', 32, 10],
    ['cargo', 15, 17], ['block'], ['enemy'], ['cargo', 5, 9], ['cargo', 8.5, 9]]) {
    assert.equal(g.valid(...args), false);
    assert.ok(g.intervene(...args));
  }
  assert.equal(g.replans, 0);
  checkDelivery(g);
  assert.ok(g.intervene('bridge'));
  assert.equal(g.bridge, true);
});
