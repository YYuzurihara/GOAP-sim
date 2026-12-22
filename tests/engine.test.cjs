const test = require('node:test');
const assert = require('node:assert/strict');
require('../engine.js');
const { create, maxEnemies, range, playerRange } = globalThis.DeliveryEngine;

function apply(game, ...commands) {
  for (const args of commands) assert.equal(game.intervene(...args), '');
}

// A guard on each road makes the broken bridge worth repairing.
function guardedCrossings() {
  return create({bridge:false,enemies:[{x:22,y:9},{x:25,y:17}]});
}

// Wait for a simulation state rather than assuming a specific walk duration.
function until(game, condition) {
  const deadline=game.time+120;
  while(game.time<deadline && game.status==='active' && !condition())game.update(.025);
  assert.ok(condition(), `Expected ${condition} at t=${game.time}, state ${game.status}, plan ${route(game)}`);
}

function checkDelivery(game) {
  game.update(180);
  assert.equal(game.status, 'done');
  assert.deepEqual(game.pos, { x: 34, y: 7 });
  assert.equal(game.carrying, false);
  assert.equal(game.cargo, null);
  assert.deepEqual(game.plan, []);
  const end = game.time;
  game.update(100);
  assert.equal(game.time, end);
}

const route = g => g.plan.map(s => s.label);
const cost = g => g.plan.reduce((sum, step) => sum + step.cost, 0);

test('the expanded map runs identically for large and small updates', () => {
  const g = create();
  assert.deepEqual(g.pos, { x: -4, y: 17 });
  assert.deepEqual(route(g), ['倉庫へ移動', '物資を積む', '橋を渡る', '物資を置く', '敵と交戦', '物資を拾い直す', '拠点へ移動', '物資を届ける']);
  assert.equal(cost(g), 63);
  assert.deepEqual(g.compareRoutes(), { bridge: 63, ford: 73 });
  const other = create();
  checkDelivery(g);
  for (let i = 0; i < 7200 && other.status === 'active'; i++) other.update(1 / 60);
  assert.equal(other.status, 'done');
  assert.ok(Math.abs(other.time - g.time) < 1e-8);
  assert.deepEqual(other.events.map(e => e.text), g.events.map(e => e.text));
  assert.equal(other.replans, 1);
});

test('cost search selects repair or the ford according to conditions', () => {
  const g = guardedCrossings();
  assert.equal(cost(g), 83);
  assert.deepEqual(g.compareRoutes(), { bridge: 83, ford: 84 });
  assert.ok(route(g).includes('木材を集める'));
  assert.ok(route(g).includes('橋を修理する'));
  checkDelivery(g);
  assert.equal(g.bridge, true);
  assert.equal(g.wood, false);

  for (const obstacle of [['block', 11, 6, 'horizontal'], ['cargo', 11, 16]]) {
    const other = guardedCrossings();
    apply(other, obstacle);
    assert.ok(route(other).includes('浅瀬を渡る'));
    checkDelivery(other);
    assert.equal(other.bridge, false);
  }
});

test('the same disruption after passing the wood shortcut favors the ford', () => {
  const g = guardedCrossings();
  apply(g, ['bridge']);
  until(g,()=>g.pos.x>12);
  assert.ok(g.pos.x > 12 && g.pos.x < 13);
  apply(g, ['bridge']);
  assert.ok(route(g).includes('浅瀬を渡る'));
  const comparison = g.compareRoutes();
  assert.ok(comparison.ford < comparison.bridge);
  checkDelivery(g);
  assert.equal(g.bridge, false);
});

test('a broken bridge mid-crossing leaves the courier safely on a bank', () => {
  for (const [x, expected] of [[14.2, 13], [16.2, 18]]) {
    const g = create({enemies:[]});
    until(g,()=>g.pos.x>=x);
    const y=g.pos.y;
    apply(g, ['bridge']);
    assert.deepEqual(g.pos, { x: expected, y });
    assert.equal(g.carrying, true);
    checkDelivery(g);
  }
});

test('a block forces a side step instead of stopping on a wide road',()=>{
  const g=create();
  g.update(.4);
  const pos=g.pos;
  const tile=g.plan[0].path[2];
  apply(g,['block',tile.x,tile.y,'vertical']);
  assert.equal(g.status,'active');
  assert.deepEqual(g.plan[0].path[0],pos);
  assert.ok(!g.plan[0].path.some(p=>p.x===tile.x&&p.y===tile.y));
  checkDelivery(g);
});

test('blocking the entire bridge approach redirects the plan until the barrier is removed',()=>{
  const g=DeliveryEngine.createSession({enemies:[]});
  assert.ok(route(g).includes('橋を渡る'));
  apply(g,['block',13,10,'vertical']);
  assert.deepEqual(g.block.tiles,[{x:13,y:9},{x:13,y:10},{x:13,y:11}]);
  assert.ok(route(g).includes('浅瀬を渡る'));
  assert.equal(g.compareRoutes().bridge,null);
  for(const {x,y} of g.block.tiles){
    assert.equal(g.valid('cargo',x,y),false);
    assert.equal(g.valid('enemy',x,y),false);
  }
  apply(g,['block']);
  assert.equal(g.block,null);
  assert.equal(g.counts.edit,2);
  assert.ok(route(g).includes('橋を渡る'));
  checkDelivery(g);
});

test('horizontal barricades cover three adjacent cells and cannot partially overlap occupied cells',()=>{
  const g=create({enemies:[{x:22,y:9}]});
  for(const args of [[11,6,'vertical'], [13,10,'horizontal'], [12,5,'horizontal'],
    [21,9,'horizontal'], [-3,17,'horizontal'], [0,17,'diagonal'], [5,10,'vertical']]){
    assert.equal(g.valid('block',...args),false);
    assert.ok(g.intervene('block',...args));
    assert.equal(g.replans,0);
    assert.equal(g.block,null);
  }
  apply(g,['block',0,17,'horizontal']);
  assert.deepEqual(g.block.tiles,[{x:-1,y:17},{x:0,y:17},{x:1,y:17}]);
  assert.equal(g.replans,1);
  for(const step of g.plan)for(const p of step.path??[]){
    assert.ok(!g.block.tiles.some(q=>q.x===p.x&&q.y===p.y));
  }
  checkDelivery(g);
});

test('one slot, adjacent pickup and impassable grounded items throughout repair',()=>{
  const g=guardedCrossings();
  assert.deepEqual(g.plan.filter(a=>a.kind!=='move').map(a=>a.kind),
    ['pickup','drop','gather','repair','pickup','unload','fight','recover','deliver']);
  const seen=new Set();
  for(let i=0;i<5000&&!g.delivered;i++){
    const p=g.pos;
    assert.ok(!(g.wood&&g.carrying));
    for(const q of [g.cargo,{x:11,y:5}].filter(Boolean)){
      assert.ok(Math.abs(p.x-q.x)+Math.abs(p.y-q.y)>=1-1e-8);
    }
    const a=g.plan[0];
    if(a.kind==='pickup')assert.equal(Math.abs(p.x-g.cargo.x)+Math.abs(p.y-g.cargo.y),1);
    if(g.wood)assert.deepEqual(g.cargo,{x:11,y:11});
    seen.add(g.load);
    g.update(.02);
  }
  assert.ok(g.delivered);
  assert.deepEqual([...seen],[null,'cargo','wood']);
});

test('a moving enemy interrupts a route outside its original range',()=>{
  const g=create();
  apply(g,['remove',1],['enemy',12,6]);
  assert.ok(!g.plan.some(s=>s.kind==='fight'));
  until(g,()=>g.pursuing);
  assert.ok(g.pursuing);
  assert.ok(g.enemies[0].x<12||g.enemies[0].y>6);
  until(g,()=>g.decision);
  assert.ok(g.fleeing);
  assert.equal(g.replans,3);
  checkDelivery(g);
  assert.ok(g.hp<100);
});

test('an enemy takes a side lane around a roadblock and an empty-handed courier can fight immediately',()=>{
  const g=create();
  apply(g,['remove',1],['block',-4,14,'vertical'],['enemy',-4,12]);
  until(g,()=>g.enemies[0].x!==-4);
  assert.ok(g.enemies[0].x>-4 || g.enemies[0].x<-4);
  assert.ok(g.pursuing);
  until(g,()=>g.fighting);
  assert.ok(g.fighting);
  assert.equal(g.stash,null);
  assert.deepEqual(g.cargo,{x:5,y:9});
  checkDelivery(g);
});

test('at four tiles the courier can fire but the enemy must close to 3.5',()=>{
  assert.equal(playerRange,4);
  assert.equal(range,3.5);
  const g=create({enemies:[{x:0,y:17}]});
  const enemy=g.enemies[0];
  assert.deepEqual(g.close,[enemy]);
  assert.deepEqual(g.attackers,[]);
  g.shoot('enemy',14,enemy);
  assert.equal(g.shots.length,0);
  g.shoot('courier',15);
  assert.equal(g.shots[0].source,'courier');
  until(g,()=>g.attackers.length>0);
  assert.ok(Math.hypot(g.pos.x-enemy.x,g.pos.y-enemy.y)<=range+1e-8);
  until(g,()=>g.shots.some(s=>s.source==='enemy'));
  checkDelivery(g);
});

test('automatic shots are locked until cargo is on the ground',()=>{
  const g=create();
  until(g,()=>g.unloading);
  assert.ok(g.carrying&&g.unloading);
  g.shoot('courier',15);
  assert.equal(g.shots.length,0);
  g.update(.5);
  assert.equal(g.enemies[0].hp,60);
  until(g,()=>g.fighting);
  assert.ok(g.fighting);
  assert.equal(g.load,null);
  assert.equal(g.stash.item,'cargo');
  assert.equal(g.cargo.x,g.stash.x);
  assert.equal(g.cargo.y,g.stash.y);
  until(g,()=>!g.enemies.length);
  assert.equal(g.enemies.length,0);
  assert.equal(g.plan[0].kind,'recover');
  until(g,()=>g.carrying);
  assert.ok(g.carrying);
  assert.equal(g.stash,null);
  checkDelivery(g);
  assert.equal(g.hp,44);
});

test('dropped wood and previously staged cargo coexist, then both are recovered',()=>{
  const g=create({bridge:false,enemies:[]});
  until(g,()=>g.wood);
  assert.ok(g.wood);
  const cargo={...g.cargo};
  apply(g,['enemy',10,8]);
  assert.ok(g.unloading);
  g.update(1.1);
  assert.ok(g.fighting);
  assert.equal(g.load,null);
  assert.equal(g.stash.item,'wood');
  assert.deepEqual(g.cargo,cargo);
  assert.ok(!g.valid('block',g.stash.x,g.stash.y));
  checkDelivery(g);
  assert.equal(g.stash,null);
  assert.ok(g.bridge);
});

test('removing the enemy or moving dropped cargo cannot duplicate the shipment',()=>{
  const g=create();
  until(g,()=>g.fighting);
  apply(g,['remove',1]);
  assert.equal(g.plan[0].kind,'recover');
  apply(g,['cargo',23,9]);
  assert.equal(g.stash,null);
  assert.equal(g.load,null);
  assert.ok(!route(g).includes('物資を拾い直す'));
  checkDelivery(g);
});

test('a bridge collapse moves grounded cargo and courier to separate safe cells',()=>{
  const g=create();
  until(g,()=>g.fighting);
  assert.ok(g.stash);
  apply(g,['bridge']);
  assert.ok(g.cargo.x<=13||g.cargo.x>=18);
  assert.notDeepEqual(g.cargo,g.pos);
  checkDelivery(g);
});

test('the courier defeats a guard with four automatic shots',()=>{
  const g=create();
  checkDelivery(g);
  assert.equal(g.events.filter(e=>e.text.includes('自動射撃')).length,4);
  assert.equal(g.hp,44);
});

test('a lethal shot stops delivery, and an intervention preserves the ongoing duel',()=>{
  const g=create({hp:10});
  until(g,()=>g.shots.some(s=>s.source==='enemy'));
  const shots=g.shots.length;
  assert.ok(shots>0);
  apply(g,['bridge']);
  assert.equal(g.shots.length,shots);
  g.update(30);
  assert.equal(g.status,'lost');
  assert.equal(g.hp,0);
  assert.equal(g.delivered,false);
  assert.equal(g.valid('bridge'),false);
});

test('external repairs while carrying timber free the slot via a return action',()=>{
  const g=create({bridge:false,enemies:[]});
  until(g,()=>g.wood);
  assert.ok(g.wood);
  apply(g,['bridge']);
  assert.ok(g.plan.some(a=>a.kind==='returnWood'));
  checkDelivery(g);
});

test('relocation can interrupt the final delivery, even on the other bank', () => {
  const g = create();
  until(g,()=>g.plan[0]?.kind==='deliver');
  assert.equal(g.plan[0].kind, 'deliver');
  apply(g, ['cargo', 5, 9]);
  assert.equal(g.carrying, false);
  assert.equal(g.progress, 0);
  assert.equal(route(g).filter(label => label === '橋を渡る').length, 2);
  checkDelivery(g);
});

test('illegal actions and interventions after delivery are non-mutating', () => {
  const g = create();
  for (const args of [['enemy', 11, 5], ['block', -4, 17], ['block', 40, 10],
    ['cargo', 15, 17], ['block'], ['cargo',11,5], ['cargo', 5, 9], ['cargo', 8.5, 9]]) {
    assert.equal(g.valid(...args), false);
    assert.ok(g.intervene(...args));
  }
  assert.equal(g.replans, 0);
  checkDelivery(g);
  assert.ok(g.intervene('bridge'));
  assert.equal(g.bridge, true);
});

test('three enemies including the initial one, and removal targets just one ID',()=>{
  const g=create();
  assert.equal(maxEnemies,3);
  assert.throws(()=>create({enemies:[{x:5,y:10},{x:6,y:10},{x:7,y:10},{x:8,y:10}]}),RangeError);
  apply(g,['enemy',21,10],['enemy',10,17]);
  assert.equal(g.enemies.length,3);
  assert.ok(!g.valid('enemy',9,9));
  assert.ok(g.intervene('enemy',9,9));
  apply(g,['remove',3]);
  assert.deepEqual(g.enemies.map(e=>e.id),[1,2]);
  assert.ok(!g.valid('remove',3));
  apply(g,['enemy',10,17]);
  assert.equal(g.enemies.at(-1).id,4);
});

test('a second enemy makes sprinting cheaper than unloading to fight',()=>{
  const g=create();
  until(g,()=>g.pos.x>12);
  apply(g,['enemy',22,10]);
  until(g,()=>g.decision);
  assert.ok(g.fleeing);
  assert.equal(g.decision.choice,'逃走');
  assert.ok(g.decision.fight>g.decision.escape);
  assert.equal(g.decision.count,2);
  while(g.fleeing){
    assert.ok(g.carrying&&!g.cargo&&!g.stash);
    g.update(.04);
  }
  assert.ok(g.hp<100);
  assert.equal(g.enemies.length,2);
  assert.ok(g.enemies.every(e=>e.hp===60));
  assert.ok(g.events.some(e=>e.text.includes('敵 2 から被弾')));
  assert.ok(g.events.some(e=>e.text.includes('敵 1 から被弾')));
  checkDelivery(g);
});

test('the same route and enemy give different plans at low HP',()=>{
  const normal=create(),weak=create({hp:40});
  until(normal,()=>normal.decision);
  until(weak,()=>weak.decision);
  assert.equal(normal.decision.choice,'交戦');
  assert.equal(weak.decision.choice,'逃走');
  assert.ok(weak.fleeing&&weak.carrying);
  checkDelivery(weak);
});

test('the game follows the GOAP crossing choice after pickup',()=>{
  for(const [options,expected] of [
    [{},'bridge'],
    [{bridge:false},'ford'],
    [{bridge:false,enemies:[]},'repair']
  ]){
    const g=DeliveryEngine.createSession(options);
    until(g,()=>g.routeDecision);
    assert.equal(g.routeDecision.action,expected);
    checkDelivery(g);
  }
});

test('a bridge change during delivery updates the displayed crossing choice',()=>{
  const g=DeliveryEngine.createSession();
  until(g,()=>g.time>=18);
  assert.equal(g.routeDecision.action,'bridge');
  apply(g,['bridge']);
  assert.equal(g.routeDecision.action,'ford');
  checkDelivery(g);
});

test('projectiles cannot switch targets and killing one foe leaves the other active',()=>{
  const g=create();
  apply(g,['remove',1],['enemy',-5,15],['enemy',-3,15]);
  const [a,b]=g.enemies;
  a.hp=10;
  g.shoot('courier',15);
  g.update(.3);
  assert.equal(g.enemies.length,1);
  assert.equal(g.target.id,b.id);
  assert.equal(b.hp,60);
  assert.ok(g.fighting);
  checkDelivery(g);
});

test('a guarded destination cannot be reached by repeatedly crossing the same range edge',()=>{
  const g=create({enemies:[]});
  until(g,()=>g.pos.x===34);
  g.hp=55;
  apply(g,['enemy',33,8]);
  assert.equal(g.decision.escape,'不可');
  assert.equal(g.decision.choice,'交戦');
  g.update(20);
  assert.equal(g.replans,1);
});

test('the escape operator also works while carrying timber',()=>{
  const g=create({bridge:false,enemies:[]});
  until(g,()=>g.wood);
  g.hp=55;
  apply(g,['enemy',11,7]);
  assert.ok(g.wood&&g.fleeing);
  const cargo={...g.cargo};
  g.update(.4);
  assert.ok(g.wood&&!g.stash);
  assert.deepEqual(g.cargo,cargo);
});
