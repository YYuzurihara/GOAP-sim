// Game-side observation shared by the browser and the simulator.
(() => {
  const keys = ['near','ford','fight','escape','exposure'];
  const labels = ['敵付近の移動','浅瀬の加算','交戦','逃走開始','逃走中の被弾リスク'];
  function observe(g) {
    const proximity = (x,y) => {
      let d = 12;
      for (const e of g.enemies) d = Math.min(d, Math.hypot(x-e.x, y-e.y));
      return 1-d/12;
    };
    return [g.enemies.length/3, 1-g.hp/100, +!!g.load, +!g.bridge,
      proximity(g.pos.x,g.pos.y), proximity(15.5,10), proximity(15.5,17),
      +!!g.block, +(g.block?.axis === 'vertical')];
  }
  const weights = values => Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
  globalThis.DeliveryObservation = {keys, labels, observe, weights};
})();
