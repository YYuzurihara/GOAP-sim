'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../engine.js');
const {createSession, tick, fixedWeights} = DeliveryEngine;

function costs(overrides = {}) {
  return () => ({...fixedWeights,...overrides});
}

function run(g, stop = () => false) {
  while (g.status === 'active' && g.time < 180 && !stop(g)) g.update(tick);
  const {contact, crossing, edit} = g.counts;
  assert.equal(g.replans, contact + crossing + edit);
  return g;
}

function result(g) {
  return [g.status, g.time, g.pos, g.hp, g.load, g.enemies, g.replans, g.counts];
}

test('unit multipliers exactly reproduce fixed GOAP, including ties and replans', () => {
  for (const setup of [{}, {bridge:false, enemies:[]}, {enemies:[{x:22,y:9},{x:24,y:16}]}]) {
    const games = [null, costs()].map(costModel =>
      createSession({...setup,costModel}));
    for (const g of games) {
      assert.deepEqual(g.weights, fixedWeights);
      assert.deepEqual(g.plan, games[0].plan);
    }
    for (const g of games) {
      run(g, state => state.time >= 16);
      assert.equal(g.intervene('bridge'), '');
      run(g);
      assert.equal(g.counts.edit, 1);
      assert.deepEqual(result(g), result(games[0]));
      assert.deepEqual(g.events, games[0].events);
    }
  }
});

test('ford price changes the planned crossing, while previews are pure and isolated', () => {
  const setup = {bridge:false, enemies:[]};
  const fixed = createSession(setup);
  const cheap = createSession({...setup, costModel:costs({ford:.5})});
  const before = JSON.stringify([fixed, cheap]);
  assert.deepEqual(fixed.compareRoutes(), {bridge:72, ford:73});
  assert.deepEqual(cheap.compareRoutes(), {bridge:72, ford:68.5});
  assert.equal(JSON.stringify([fixed, cheap]), before);
  assert.ok(fixed.plan.some(s => s.kind === 'repair'));
  const crossing = cheap.plan.find(s => s.label === '浅瀬を渡る');
  assert.equal(crossing.cost, crossing.length + 4.5);
  run(cheap);
  assert.equal(cheap.routeDecision.action, 'ford');
  assert.equal(cheap.status, 'done');
  assert.equal(fixed.time, 0);
  assert.equal(fixed.replans, 0);
  assert.equal(fixed.weights.ford, 1);
});

test('weighted walking and combat costs do not rescale movement or firing timers', () => {
  const fixed = createSession();
  const game = createSession({costModel:costs({near:1.05, fight:.5})});
  const crossing = game.plan.find(s => s.label === '橋を渡る');
  assert.ok(crossing.cost > crossing.length);
  assert.equal(game.plan.find(s => s.kind === 'fight').cost, 4.5);
  run(fixed);
  run(game);
  assert.equal(game.status, 'done');
  assert.deepEqual(game.counts, {contact:1,crossing:1,edit:0});
  assert.deepEqual(result(game), result(fixed));
  assert.deepEqual(game.events.map(e => e.time), fixed.events.map(e => e.time));
});

test('fight cost can flip the choice; escape start and enemy exposure charge separately', () => {
  const fixed = run(createSession(), g => g.decision);
  assert.ok(fixed.unloading);
  const games = [{}, {escape:.5}, {exposure:.5}].map(extra => {
    const g = createSession({costModel:costs({fight:2,...extra})});
    run(g, state => state.decision);
    assert.ok(g.fleeing && g.carrying);
    assert.ok(g.decision.fight > g.decision.escape);
    return g;
  });
  const [normal, lowerStart, lowerExposure] = games.map(g => g.plan[0]);
  assert.deepEqual(normal.path, lowerStart.path);
  assert.deepEqual(normal.path, lowerExposure.path);
  assert.ok(Math.abs(normal.cost - lowerStart.cost - 7/2) < 1e-8);
  const exposure = normal.cost - normal.length - 7;
  assert.ok(exposure > 0);
  assert.ok(Math.abs(normal.cost - lowerExposure.cost - exposure/2) < 1e-8);
  for (const g of games) {
    run(g);
    assert.equal(g.status, 'done');
    assert.deepEqual(result(g), result(games[0]));
  }
});

test('the cost function observes physical bridge state at replan and crossing confirmation', () => {
  const costModel = game => ({...fixedWeights,ford:game.bridge?1:.5});
  const g = createSession({enemies:[],costModel});
  assert.equal(g.weights.ford, 1);
  assert.equal(g.intervene('bridge'), '');
  assert.equal(g.weights.ford, .5);
  run(g, state => state.routeDecision);
  assert.equal(g.routeDecision.action, 'ford');
  assert.equal(g.bridge, false);
  assert.equal(g.weights.ford, .5);
  assert.equal(g.intervene('bridge'), '');
  assert.equal(g.weights.ford, 1);
  assert.equal(g.counts.edit, 2);
});
