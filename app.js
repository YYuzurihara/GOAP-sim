(() => {
  'use strict';
  const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const paths = {
    play: 'M6 4L20 12 6 20Z',
    pause: 'M6 4H10V20H6ZM14 4H18V20H14Z',
    mute:'M11 4L5 9H2V15H5L11 20ZM16 9L22 15M22 9L16 15',
    sound:'M11 4L5 9H2V15H5L11 20ZM16 8Q20 12 16 16M19 5Q26 12 19 19',
    help:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM9 9C9 5 15 5 15 9C15 12 12 11 12 14M12 17H12.1',
    clock:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM12 6V12L16 14',
    info:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM12 11V16M12 7H12.1',
    expand:'M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15',
    shrink:'M9 3V9H3M21 9H15V3M3 15H9V21M15 21V15H21',
    reset:'M3 11A9 9 0 1 1 5 18M3 4V11H10',
    refresh:'M3 11A9 9 0 0 1 19 6L21 9M21 4V9H16M21 13A9 9 0 0 1 5 18L3 15M3 20V15H8',
    path:'M7 18A2.5 2.5 0 1 1 2 18A2.5 2.5 0 1 1 7 18H16A3 3 0 1 0 16 12H8A3 3 0 1 1 8 6H17A2.5 2.5 0 1 1 22 6A2.5 2.5 0 1 1 17 6Z',
    steps:'M2.5 5L4 6.5L7 3M11 5H21M2.5 12L4 13.5L7 10M11 12H21M2.5 19L4 20.5L7 17M11 19H21',
    flag:'M5 21V4C10 0 14 8 21 4V14C14 18 10 10 5 14',
    terminal:'M4 5L11 12L4 19M13 19H21',
    bolt:'M14 2L4 14H11L10 22L20 9H13Z',
    close:'M6 6L18 18M6 18L18 6',check:'M4 12L9 17L20 6'
  };
  function icon(name){
    const filled=['play','pause','bolt'].includes(name);
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(filled?'currentColor':'none')+'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
  }
  all('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i));
  all('[data-art]').forEach(el=>Landscape.icon(el.dataset.art,el));
  const world=$('#world'),map=Landscape.setup(world,DeliveryEngine.roadLines);
  const tools=all('[data-tool]'),modal=$('#modal');
  const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
  const playing=()=>running&&!tool&&!modal.open&&game.status!=='done'&&!document.hidden;
  let game, schedule, running=false, rate=1, tool=null, hover=null, showPath=true;
  let context, sound=false, log=[], seen=0, toastTimer;
  function chime(...notes){
    if(!sound||!context)return;
    notes.forEach((freq,i)=>{
      const osc=context.createOscillator(),gain=context.createGain(),t=context.currentTime+.1*i;
      osc.type='triangle';osc.frequency.value=freq;
      gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(.105,t+.008);gain.gain.exponentialRampToValueAtTime(.001,t+.16);
      osc.connect(gain).connect(context.destination);osc.start(t);osc.stop(t+.17);
    });
  }
  $('#sound').onclick=()=>{
    sound=!sound;
    if(sound){
      context ||= new AudioContext();
      context.resume(); chime(600,850);
    }
    const el=$('#sound');
    el.innerHTML=icon(sound?'sound':'mute');
    el.title='効果音を'+(sound?'オフ':'オン');
    el.setAttribute('aria-label',el.title);el.setAttribute('aria-pressed',String(sound));
  };
  function toast(msg,stay=false){
    clearTimeout(toastTimer);
    const el=$('#notice');el.textContent=msg;el.hidden=!msg;
    if(msg&&!stay)toastTimer=setTimeout(()=>{el.hidden=true},2300);
  }
  function logRow({time,text,style}){
    const row=document.createElement('div');
    row.className='logLine '+style;
    const stamp=document.createElement('time');stamp.textContent=clock(time);
    const desc=document.createElement('span');desc.textContent=text;
    row.append(stamp,desc);return row;
  }
  function add(text,style='',time=game.time){
    const item={time,text,style};
    log.push(item);
    const feed=$('#feed');
    feed.append(logRow(item));feed.scrollTop=feed.scrollHeight;
  }
  function readEvents(style=''){
    for(;seen<game.events.length;seen++){
      const event=game.events[seen];
      add(event.text,style,event.time);
    }
  }
  const sumCost=()=>Math.round(schedule.reduce((t,a)=>t+a.cost,0)*10)/10;
  function explainRoute(){
    const costs=game.compareRoutes();
    if(!costs)return;
    const label=game.bridge?'橋':'橋を修理';
    add('コスト比較　'+label+' '+(costs.bridge??'不可')+' ／ 浅瀬 '+(costs.ford??'不可'),'plan');
  }
  function reset(){
    game=DeliveryEngine.create();
    running=false;tool=null;hover=null;log=[];seen=0;
    schedule=game.plan.slice();$('#feed').replaceChildren();
    toast('');
    readEvents();
    explainRoute();
    render();
  }
  function updatePlan(){
    const el=$('#steps'), next=game.plan[0];
    el.replaceChildren();
    el.classList.toggle('long',schedule.length>5);
    if(!schedule.length){
      el.innerHTML='<p class="blocked">経路が見つかりません。通行止めを解除するか、橋を直してください。</p>';
    }
    const n=schedule.length-game.plan.length;
    $('#planCount').textContent=schedule.length>5?'（全'+schedule.length+'手）':'';
    schedule.forEach((a,i)=>{
      const item=document.createElement('li');
      item.className=i<n?'done':a===next?'current':'';
      item.innerHTML='<span class="num">'+(i<n?icon('check'):i+1)+'</span><span>'+a.label+'</span>';
      item.title='コスト '+(Math.round(a.cost*10)/10);
      if(a===next){
        const label=playing()?'実行中':game.time>0?'停止中':'次の行動';
        item.insertAdjacentHTML('beforeend','<span class="badge">'+label+'</span><span class="bar"></span>');
      }
      el.append(item);
    });
    $('#changes').textContent=game.replans;
    $('#cost').textContent=schedule.length?sumCost():'—';
    const box=$('#stepsWrap'),current=$('.current');
    if(current){
      const offset=current.getBoundingClientRect().top-box.getBoundingClientRect().top;
      if(n===0)box.scrollTop=0;
      else if(offset+current.offsetHeight*1.7>box.clientHeight||offset<0)box.scrollTop+=offset-current.offsetHeight;
    }else box.scrollTop=box.scrollHeight;
  }
  const options={
    cargo:['物資を移動','物資の移動先'],
    block:['通行止め','道を塞ぐ場所','規制を解除'],
    enemy:['敵を配置','敵の出現場所','敵を撤去']
  };
  function render(){
    const done=game.status==='done', waiting=game.status==='waiting';
    const play=$('#play');
    play.innerHTML=done?icon('reset')+'もう一度':running?icon('pause')+'一時停止':icon('play')+(game.time>0?'再開':'スタート');
    play.disabled=!!tool;
    const s=$('#status');
    s.dataset.state=done?'done':tool||waiting||!playing()?'pause':'run';
    s.textContent=done?'配送完了':tool?'配置中':waiting?'経路なし':playing()?'配送中':game.time>0?'一時停止':'待機中';
    $('#result').hidden=!done;
    if(done)$('#result span').textContent='配送時間 '+clock(game.time)+'　再計画 '+game.replans+'回';
    world.classList.toggle('placing',!!tool);
    for(const btn of tools){
      const k=btn.dataset.tool, undo=k==='bridge'?!game.bridge:k!=='cargo'&&!!game[k];
      btn.disabled=done;
      btn.classList.toggle('changed',undo);
      btn.setAttribute('aria-pressed',k===tool?'true':'false');
      btn.querySelector('span').textContent=k===tool?'キャンセル':k==='bridge'?(undo?'橋を直す':'橋を壊す'):options[k][undo?2:0];
    }
    $('#instructions').textContent=tool?'道の「＋」を選んでください':done?'「もう一度」で再挑戦できます':'マップに変化を起こして計画を変えよう';
    updatePlan();updateMeter();
  }
  function updateMeter(){
    const timer=$('#timer time'), text=clock(game.time);
    if(timer.textContent!==text)timer.textContent=text;
    const bar=$('.bar');
    if(bar)bar.style.width=game.progress*100+'%';
  }
  function togglePlay(){
    if(tool||modal.open)return;
    if(game.delivered)reset();
    running=!running;
    if(running&&!game.time)add('配送を開始しました');
    if(!running)add('一時停止しました');
    else if(game.time)add('配送を再開しました');
    chime(running?650:420);render();
  }
  function intervene(type,x,y){
    const error=game.intervene(type,x,y);
    if(error){toast(error+'　道の「＋」を選択',true);return}
    tool=null;hover=null;readEvents('notice');
    schedule=game.plan.slice();
    if(!schedule.length)toast('経路なし　通行止めや橋を確認してください',true);
    else {
      const change=game.plan.find(a=>['fight','repair'].includes(a.kind)||a.label==='浅瀬を渡る');
      const desc=change?{repair:'木材で橋を修理',move:'南の浅瀬を経由',fight:'敵を追い払う'}[change.kind]:game.plan[0].label;
      toast('再計画　'+desc);
      explainRoute();
      add('新しいプラン　'+game.plan.map(a=>a.label).join(' → '));
    }
    chime(350,490);render();
  }
  function selectTool(k){
    hover=null;toast('');
    if(tool===k){tool=null;render();return}
    if(k==='bridge'||(k!=='cargo'&&game[k])){intervene(k);return}
    tool=k;toast(options[k][1]+'を道の「＋」から選択',true);
    render();
    if(world.getBoundingClientRect().top<0)world.scrollIntoView({block:'center',behavior:'smooth'});
  }
  function point(e){
    const rect=world.getBoundingClientRect();
    const x=(e.clientX-rect.left)*512/rect.width,y=(e.clientY-rect.top)*320/rect.height;
    let best=null, dist=15;
    for(const cell of map.tiles){
      const d=Math.hypot(x-(16*cell.x+8),y-(16*cell.y+8));
      if(d<dist){best=cell;dist=d}
    }
    return best;
  }
  world.addEventListener('pointermove',e=>{if(tool)hover=point(e)});
  world.addEventListener('pointerleave',()=>{hover=null});
  world.onclick=e=>{
    if(!tool)return;
    const p=point(e);
    if(p)intervene(tool,p.x,p.y);
    else toast('道の「＋」を選んでください',true);
  };
  tools.forEach(btn=>btn.onclick=()=>selectTool(btn.dataset.tool));
  $('#play').onclick=togglePlay;
  $('#reset').onclick=()=>{reset();chime(500,350)};
  all('[data-speed]').forEach(btn=>btn.onclick=()=>{
    rate=Number(btn.dataset.speed);
    all('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
  });
  $('#route').onclick=()=>{showPath=!showPath;$('#route').setAttribute('aria-checked',String(showPath))};
  $('#expand').onclick=()=>{
    const zoom=document.body.classList.toggle('zoom'),btn=$('#expand');
    btn.innerHTML=icon(zoom?'shrink':'expand');btn.title=zoom?'元の大きさに戻す':'マップを拡大';btn.setAttribute('aria-label',btn.title);
  };
  function dialog(mode){
    $('#modalTitle').textContent={how:'遊び方',cost:'計画のルール',history:'行動ログ'}[mode];
    $('#guide').hidden=mode!=='how';$('#rules').hidden=mode==='history';
    $('#history').hidden=mode!=='history';
    if(mode==='history')$('#history').replaceChildren(...log.map(logRow));
    modal.showModal();$('.dialogBody').scrollTop=0;
  }
  $('#how').onclick=()=>dialog('how');
  $('#costInfo').onclick=()=>dialog('cost');
  $('#logOpen').onclick=()=>dialog('history');
  $('#dismiss').onclick=()=>modal.close();
  modal.onclick=e=>{if(e.target===modal)modal.close()};
  document.addEventListener('keydown',e=>{
    if(e.repeat||modal.open)return;
    if(e.key==='Escape'){
      if(tool)selectTool(tool);
      else if(document.body.classList.contains('zoom'))$('#expand').click();
    }else if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();togglePlay()}
  });
  let last=performance.now(),lastPaint=0;
  function frame(t){
    const dt=Math.min(.12,(t-last)/1000);last=t;
    if(playing()){
      const current=game.plan[0];
      game.update(dt*rate);
      if(game.plan[0]!==current){
        readEvents();
        if(game.delivered){running=false;chime(520,660,780,1040);toast('')}
        else chime(700);
        render();
      }else updateMeter();
    }
    if(t-lastPaint>30){
      map.draw(game,t/1000,{showPath,playing:playing(),tool,hover});lastPaint=t;
    }
    requestAnimationFrame(frame);
  }
  reset();
  requestAnimationFrame(frame);
})();
