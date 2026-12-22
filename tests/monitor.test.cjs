'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../engine.js');
require('../observation.js');
require('../model/browser-data.js');
require('../inference.js');

const {createSession,tick}=DeliveryEngine;
const {model,trace}=DeliveryCosts;

test('only NN mode captures inputs and prices, exactly once per plan, including pre-start edits',()=>{
  const base=createSession();
  assert.equal(trace(base),undefined);
  const game=createSession({costModel:model,enemies:[]});
  const calls=trace(game);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].input,Array(9).fill(0));
  assert.equal(calls[0].time,0);
  assert.equal(calls[0].output,game.weights);
  game.compareRoutes();
  assert.equal(calls.length,1);
  assert.equal(game.intervene('block',13,10,'vertical'),'');
  assert.deepEqual(calls[1].input.slice(-2),[1,1]);
  assert.equal(game.intervene('block'),'');
  assert.equal(game.intervene('block',11,6,'horizontal'),'');
  assert.deepEqual(calls[3].input.slice(-2),[1,0]);
  assert.deepEqual(calls[1].input.slice(-2),[1,1]);
  assert.equal(calls.length,game.replans+1);
  assert.equal(calls.at(-1).output,game.weights);
  assert.equal(trace(createSession({costModel:model})).length,1);
});

test('intervention and crossing decisions at the same instant both retain the physical observation',()=>{
  const g=createSession({costModel:model,enemies:[]});
  while(!g.carrying && g.time<20)g.update(tick);
  assert.ok(g.carrying);
  const before=trace(g).length;
  assert.equal(g.intervene('bridge'),'');
  const [edit,route]=trace(g).slice(before);
  assert.match(edit.reason,/橋が壊れ/);
  assert.match(route.reason,/渡河の確定/);
  assert.equal(edit.time,route.time);
  assert.equal(route.number,edit.number+1);
  assert.deepEqual(edit.input.slice(2,4),[1,1]);
  assert.deepEqual(route.input,edit.input);
  const n=trace(g).length;
  g.compareRoutes();
  g.update(tick);
  assert.equal(trace(g).length,n);
});

test('comparison replay records encounter inputs and still matches the measured trained NN run',()=>{
  const {scene,learned}=CostResults.example;
  const g=createSession({...scene,costModel:model});
  for(let i=0; i<CostResults.settings.timeout/tick && g.status==='active';i++){
    if(i===scene.event.tick)g.intervene(...scene.event.args);
    g.update(tick);
  }
  assert.equal(g.replans,learned.replans);
  assert.equal(g.delivered,learned.ok);
  assert.equal(g.hp,learned.hp);
  assert.equal(trace(g).length,learned.replans+1);
  for(const [i,entry] of trace(g).entries()){
    assert.equal(entry.number,i+1);
    assert.equal(entry.input.length,9);
    assert.deepEqual(Object.keys(entry.output),DeliveryCosts.keys);
    assert.ok(entry.reason);
    assert.ok(i===0||entry.time>=trace(g)[i-1].time);
  }
});
