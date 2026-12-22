// Replay one test scenario in three synchronized instances of the actual game.
(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const costs=DeliveryCosts,r=CostResults,engine=DeliveryEngine;
  const models={base:null,initial:costs.initial,learned:costs.model};
  const names={base:'標準 GOAP',initial:'学習前NN',learned:'学習済みNN'};
  const dialog=$('#evaluation'),play=$('#playBoth');
  const policyPanel=PolicyMonitor.attach($('#trialPolicy'));
  const initialCounter=PolicyMonitor.counter($('#initialCount')), trainedCounter=PolicyMonitor.counter($('#trialCount'));
  const modes=Object.keys(names),scene=r.example.scene;
  const count=n=>n.toLocaleString('ja-JP')+'回';
  const signed=(n,places)=>(n<0?'−':n>0?'+':'')+Math.abs(n).toFixed(places);
  let views,pair,frameId,running=false,ticks,previous,pending;

  function makeGame(mode,edits=[],scene={}){
    const g=engine.createSession({...scene,costModel:models[mode]});
    for(const args of edits)g.intervene(...args);
    return g;
  }
  function showWeights(game){
    const mode=modes.find(k=>models[k]===game.costModel);
    $('#weightTitle').textContent='現在のプランの倍率　'+names[mode];
    $('#weightList').replaceChildren();
    costs.keys.forEach((k,i)=>{
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      const w=game.weights[k];
      dt.textContent=costs.labels[i];
      dd.textContent='× '+w.toFixed(2)+'　→　'+(costs.base[i]*w).toFixed(2);
      $('#weightList').append(dt,dd);
    });
  }
  function row(body,cells,highlight=false){
    const tr=document.createElement('tr');
    if(highlight)tr.className='highlight';
    for(const value of cells){
      const td=document.createElement('td');
      td.textContent=value;tr.append(td);
    }
    $(body).append(tr);
  }
  function eventLabel({tick,args}){
    const [type,,,axis]=args;
    const change={
      bridge:scene.bridge?'橋が崩落':'橋が復旧',
      enemy:'敵を追加',
      cargo:'物資を移動',
      block:(axis==='vertical'?'縦':'横')+'3マスを通行止め'
    };
    return Number((tick*engine.tick).toFixed(2))+'秒で'+change[type];
  }
  function populate(){
    const {base,learned,paired:p,settings:s}=r;
    $('#baseMean').textContent=base.avg.toFixed(2);
    $('#rlMean').textContent=learned.avg.toFixed(2);
    $('#difference').textContent='標準比 '+signed((learned.avg/base.avg-1)*100,1)+'%';
    $('#sampleCount').textContent='テスト '+count(base.count)+' の平均再計画回数';
    const labels={vertical:'縦3マス規制',horizontal:'横3マス規制',bridge:'橋の崩落',cargo:'物資の移動',enemy:'敵の追加'};
    for(const [kind,group] of Object.entries(r.groups)){
      const change=k=>modes.map(m=>count(group[m][k])).join(' → ');
      row('#byIntervention',[labels[kind],change('total'),change('wins')]);
    }
    for(const key of modes){
      const a=r[key];
      row('#scoreRows',[names[key],count(a.total),a.avg.toFixed(2)+'回',count(a.wins),signed(a.reward,3)],key==='learned');
      row('#reasons',[names[key],count(a.contact),count(a.crossing),count(a.edit),a.time.toFixed(1)+'秒'],key==='learned');
    }
    $('#pairedResults').textContent=`3方式とも配送に成功した${count(p.base.count)}の平均再計画回数は学習前後で ${p.base.avg.toFixed(2)} → ${p.learned.avg.toFixed(2)} 回。減少 ${count(p.less)}、同数 ${count(p.equal)}、増加 ${count(p.more)}。`;
    $('#methodInfo').textContent=`橋の崩落、物資の移動、敵の追加、縦3マスの通行止め、横3マスの通行止めを各${count(base.count/5)}試しました。初期配置や介入時刻をランダムに決め、3方式で同じ条件を使いました。介入は配送ごとに1回で、制限時間は${s.timeout}秒です。`;
    $('#rewards').textContent=`1回の更新で${s.batchSize}通りの条件を各${count(s.samples)}試し、計${count(s.updates)}更新しました。同じ条件で行った他の${count(s.samples-1)}の結果を基準に、各計画の方策損失を「−（その後の累積報酬 − 基準値）× 選んだ値の対数確率密度」とします。これを線形層まで逆伝播し、Adam で更新します。`;
    $('#fitting').textContent=`下表は検証結果です。更新${count(r.update)}の時点でのモデルを採用しました。`;
    for(const h of r.history)row('#validationRows',[count(h.update),signed(h.reward,3),h.avg.toFixed(2)+'回',count(h.wins)+' / '+count(h.count)],h.update===r.update);
    $('#exampleTitle').textContent='学習済みNNで再計画が最も減った例　#'+r.example.id;
    $('#setupLabel').textContent=`初期の敵 ${scene.enemies.length}体・${eventLabel(scene.event)}`;
  }

  const finished=g=>g.status!=='active'||ticks*engine.tick>=r.settings.timeout;
  const done=()=>pair.every(finished);
  function pause(){
    running=false;cancelAnimationFrame(frameId);
  }
  function reset(){
    pause();pending=0;ticks=0;
    pair=modes.map(m=>makeGame(m,[],scene));
    paint();
  }
  function paint(){
    const sliding=views.some(v=>v.pins.active);
    initialCounter(pair[1]);
    trainedCounter(pair[2]);
    policyPanel.update(pair[2]);
    pair.forEach((g,i)=>{
      const v=views[i];
      v.pins.sync(g,running&&!finished(g));
      v.map.draw(g,g.time,{showPath:true,playing:running&&!sliding&&!finished(g)});
      const state=g.delivered?'配送完了':g.status==='lost'?'配送失敗':g.status==='waiting'?'経路なし':
        finished(g)?'時間切れ':v.pins.active?'再計画中':g.plan[0]?.label||'準備中';
      v.now.textContent=state;
      v.now.classList.toggle('failed',finished(g)&&!g.delivered);
      v.count.textContent='再計画 '+g.replans+' 回';
      v.detail.textContent='敵 '+count(g.counts.contact)+'　渡河 '+count(g.counts.crossing)+'　介入 '+count(g.counts.edit)+'　｜　HP '+g.hp+'　'+g.time.toFixed(1)+' 秒';
    });
    const d=pair[2].replans-pair[0].replans;
    const reward=g=>signed((g.delivered?1:-1)-0.1*g.replans,1);
    $('#trialDifference').textContent=done()?
      '再計画　'+pair.map(g=>count(g.replans)).join(' → ')+'　｜　累積報酬　'+pair.map(reward).join(' → '):
      '同じ条件で3方式を比較します。'+(ticks?'学習前後の差は '+(d>0?'+':'')+d+' 回。':'番号を押すと行動を確認できます。');
    play.textContent=done()?'再プレイ 4×':running?'一時停止':'同時再生 4×';
    $('#endBoth').disabled=done();
  }
  function advance(){
    for(const g of pair){
      if(finished(g))continue;
      if(ticks===scene.event.tick)g.intervene(...scene.event.args);
      g.update(engine.tick);
    }
    ticks++;
  }
  function frame(now){
    if(!running||!dialog.open)return;
    const dt=document.hidden||$('#policyHistory').open?0:Math.min(120,now-previous)/1000;
    previous=now;
    if(views.some(v=>v.pins.active)){
      views.forEach(v=>v.pins.tick(dt));
    }else{
      pending+=dt*4;
      while(pending>=engine.tick&&!done()){
        advance();pending-=engine.tick;
        if(pair.some((g,i)=>g.replans!==views[i].pins.count)){pending=0;break}
      }
    }
    if(done())pause();
    paint();
    if(running)frameId=requestAnimationFrame(frame);
  }
  function revealMonitor(){
    // Keep the controls, all maps and the NN panel together when there is room.
    const body=dialog.querySelector('.dialogBody');
    const top=body.getBoundingClientRect().top;
    const controls=dialog.querySelector('.trialTools').getBoundingClientRect().top;
    const bottom=$('#trialPolicy').getBoundingClientRect().bottom+5;
    const offset=Math.min(controls-top,bottom-top-body.clientHeight);
    if(offset>0)body.scrollTop+=offset;
  }
  play.onclick=()=>{
    if(done())reset();
    if(running)pause();
    else{running=true;previous=performance.now();frameId=requestAnimationFrame(frame)}
    paint();
    if(running)revealMonitor();
  };
  $('#resetBoth').onclick=reset;
  $('#endBoth').onclick=()=>{
    pause();
    views.forEach(v=>v.pins.finish());
    while(!done())advance();
    paint();
    revealMonitor();
  };
  $('#evalClose').onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
  dialog.onclose=pause;
  function open(){
    if(!views){
      populate();
      views=modes.map((_,i)=>{
        const get=selector=>$('#run'+i).querySelector(selector);
        const pins=new PlanMarkers(get('.markers'),p=>{
          pause();paint();pins.focus(p.n);
          $('#trialDifference').textContent=names[modes[i]]+'　'+p.n+'　'+p.label+'　コスト '+p.step.cost.toFixed(2);
        });
        return {pins,map:Landscape.setup(get('canvas'),engine.roadLines),now:get('.now'),
          count:get('.numReplans'),detail:get('.breakdown')};
      });
    }
    dialog.showModal();$('#evaluation .dialogBody').scrollTop=0;
    reset();
  }
  globalThis.CostComparison={open,makeGame,showWeights};
})();
