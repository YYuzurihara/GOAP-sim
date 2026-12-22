// Synchronous environment for Python. All policy decisions are external.
'use strict';
const fs = require('node:fs');
require('./engine.js');
require('./observation.js');
const {tick,roadLines,createSession} = DeliveryEngine;
const {observe,weights} = DeliveryObservation;
const buffer = Buffer.alloc(4096);
function receive() {
  // The caller sends one JSON line and waits for a response before sending another.
  let line = '';
  while (!line.endsWith('\n')) {
    const n = fs.readSync(0,buffer,0,buffer.length,null);
    if (!n) return null;
    line += buffer.toString('utf8',0,n);
  }
  return JSON.parse(line);
}
const send = message => fs.writeSync(1, JSON.stringify(message)+'\n');
function requestWeights(game) {
  send(observe(game));
  return weights(receive());
}

function mapInfo() {
  const g = createSession({enemies:[]});
  const map = {tick, enemy:[], cargo:[], horizontal:[], vertical:[]};
  const road = new Set();
  for (const [[left,y],[right]] of roadLines) {
    for (let x=left; x<=right; x++) road.add(x+','+y);
  }
  for (const id of road) {
    const [x,y] = id.split(',').map(Number);
    for (const k of ['enemy','cargo']) if (g.valid(k,x,y)) map[k].push([x,y]);
    for (const axis of ['vertical','horizontal']) {
      if (!g.valid('block',x,y,axis)) continue;
      // A full-width closure across a three-tile road, not along a lane.
      const dx = axis === 'horizontal' ? 2 : 0, dy = 2-dx;
      if (!road.has((x-dx)+','+(y-dy)) && !road.has((x+dx)+','+(y+dy))) {
        map[axis].push([x,y]);
      }
    }
  }
  return map;
}

function play(scene, timeout, costModel) {
  const game = createSession({...scene,costModel});
  const {event} = scene;
  for (let i=0; i<timeout/tick && game.status==='active'; i++) {
    if (i===event.tick) {
      const error = game.intervene(...event.args);
      if (error) throw Error(error+' '+JSON.stringify(scene));
    }
    game.update(tick);
  }
  const {replans,counts,time,hp,delivered,status} = game;
  if (counts.edit!==1 || replans!==counts.edit+counts.crossing+counts.contact) {
    throw Error('Invalid intervention or replan count: '+JSON.stringify(scene));
  }
  return {ok:delivered,replans,...counts,time:+time.toFixed(5),hp,status};
}

if (require.main === module) {
  for (let job; (job=receive())!==null;) {
    send(job==='map' ? mapInfo() : play(job.scene,job.timeout,job.policy ? requestWeights : null));
  }
}
module.exports = {play};
