(() => {
  'use strict';
  const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const paths = {
    compare:'M3 3H21V21H3ZM12 3V21M7 8V16M17 11V16',
    play: 'M6 4L20 12 6 20Z',
    pause: 'M6 4H10V20H6ZM14 4H18V20H14Z',
    clock:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM12 6V12L16 14',
    expand:'M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15',
    shrink:'M9 3V9H3M21 9H15V3M3 15H9V21M15 21V15H21',
    reset:'M3 11A9 9 0 1 1 5 18M3 4V11H10',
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
  const axisButtons=all('[data-axis]');
  let blockAxis='vertical';
  const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
  const dialogOpen=()=>modal.open||$('#evaluation').open||$('#policyHistory').open;
  const policyPanel=PolicyMonitor.attach($('#livePolicy'));
  const costModes=all('[data-cost]');
  let mode='base', setup=[];
  let linked;
  const pins=new PlanMarkers($('#pins'),p=>describe(p.label),n=>{
    if(linked===n)return;
    linked=n;
    const rows=$('#steps').children;
    for(const row of rows)row.classList.remove('linked');
    if(n&&rows[n-1]){
      const row=rows[n-1],box=$('#stepsWrap');
      row.classList.add('linked');
      if(pins.active||!row.matches(':hover')){
        const top=row.offsetTop;
        if(top<box.scrollTop||top+row.offsetHeight>box.scrollTop+box.clientHeight)
          box.scrollTop=top-box.clientHeight/2;
      }
    }
  });
  function describe(label){
    dialog('catalog');
    const dt=all('#catalog dt').find(el=>el.innerHTML.split('<br>').includes(label));
    if(dt){
      $('#modalTitle').textContent=label+' の説明';
      dt.classList.add('selected');dt.nextElementSibling.classList.add('selected');
      dt.scrollIntoView({block:'center'});
    }
  }
  const playing=()=>!pins.active&&running&&!tool&&!dialogOpen()&&!game.delivered&&game.hp>0&&!document.hidden;
  let pending=0;
  let game, schedule, running=false, rate=1, tool=null, hover=null, showPath=true;
  let log=[], seen=0, toastTimer;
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
      add(event.text,event.text.includes('→')?'plan':style,event.time);
    }
  }
  function explainRoute(){
    const costs=game.compareRoutes();
    if(!costs)return;
    const label=game.bridge?'橋':'橋を修理';
    add('コスト比較　'+label+' '+(costs.bridge??'不可')+' ／ 浅瀬 '+(costs.ford??'不可'),'plan');
  }
  function reset(edits=[]){
    setup=edits;pending=0;
    game=CostComparison.makeGame(mode,setup);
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
      el.innerHTML='<p class="blocked">'+(game.routeError||'経路が見つかりません')+'。通行止めや橋の状態を変えると再計画します。</p>';
    }
    const n=schedule.length-game.plan.length;
    schedule.forEach((a,i)=>{
      const item=document.createElement('li');
      item.className=i<n?'done':a===next?'current':'';
      item.innerHTML='<span class="num">'+(i<n?icon('check'):i+1)+'</span><span>'+a.label+'</span>';
      item.tabIndex=0;item.setAttribute('role','button');
      item.onclick=()=>describe(a.label);
      item.onkeydown=e=>{if(e.key==='Enter'||e.code==='Space'){e.preventDefault();e.stopPropagation();item.click()}};
      item.onpointerenter=()=>{if(!pins.active)pins.focus(i+1)};
      item.onpointerleave=()=>{if(!pins.active)pins.focus(null)};
      item.title='コスト '+(Math.round(a.cost*10)/10);
      if(a===next){
        const label=game.hp===0?'敗北':playing()?'実行中':game.time>0?'停止中':'次の行動';
        item.insertAdjacentHTML('beforeend','<span class="badge">'+label+'</span><span class="bar"></span>');
      }
      el.append(item);
    });
    $('#changes').textContent=game.replans;
    const d=game.decision,route=game.routeDecision;
    $('#decision').hidden=!d&&!route;
    if(d&&(!route||d.time>=route.time)){
      $('#decision').innerHTML='<b>GOAP の判断　'+d.choice+'</b><span>HP '+d.hp+'　敵 '+d.count+'体</span>'+
        '<div>交戦 '+d.fight+'　／　逃走 '+d.escape+(d.risky?'　交戦リスク大':'')+'</div>';
    }else if(route){
      $('#decision').innerHTML='<b>GOAP　'+route.label+'</b><span>'+clock(route.time)+'</span>'+
        '<div>'+(route.bridge?'判断時の橋は健在':'判断時の橋は崩落')+'</div>';
    }
    const box=$('#stepsWrap'),current=$('.current');
    if(current){
      const offset=current.getBoundingClientRect().top-box.getBoundingClientRect().top;
      if(n===0)box.scrollTop=0;
      else if(offset+current.offsetHeight*1.7>box.clientHeight||offset<0)box.scrollTop+=offset-current.offsetHeight;
    }else box.scrollTop=box.scrollHeight;
  }
  const options={
    cargo:['物資を移動','物資の移動先'],
    block:['通行止め','3マスの中心','規制を解除'],
    enemy:['敵を配置','敵の出現場所','敵を撤去']
  };
  function render(){
    policyPanel.update(game);
    $('#pins').hidden=!!tool||!showPath||game.delivered||game.hp<=0;
    if(!tool){
      const changes=pins.sync(game,showPath&&!game.delivered&&game.hp>0);
      if(changes)add('計画の変更　'+changes.join(' ／ '),'plan');
    }
    const lost=game.status==='lost',done=game.delivered||lost, waiting=game.status==='waiting';
    for(const b of costModes){
      b.setAttribute('aria-pressed',String(b.dataset.cost===mode));
      b.disabled=running||!!game.time||!!tool;
      b.title=b.disabled?'リセットしてから方式を変更できます':'開始前に切り替えできます';
    }
    const play=$('#play');
    play.innerHTML=done?icon('reset')+'もう一度':running?icon('pause')+'一時停止':icon('play')+(game.time>0?'再開':'スタート');
    play.disabled=!!tool&&tool!=='enemy';
    if(tool==='enemy'&&running)play.innerHTML=icon('play')+'再開';
    const s=$('#status');
    s.dataset.state=done?'done':tool||waiting||!playing()?'pause':'run';
    const live=game.fleeing?'逃走中':game.unloading?'荷下ろし中':game.fighting?'交戦中':game.pursuing?'敵が追跡中':game.plan[0]?.kind==='recover'?'回収中':'配送中';
    s.textContent=lost?'配送失敗':done?'配送完了':tool?'配置中':pins.active?'再計画中':waiting?'経路なし':playing()?live:game.time>0?'一時停止':'待機中';
    s.classList.toggle('alert',playing()&&(game.pursuing||game.fighting||game.unloading));
    $('#result').hidden=!done;
    if(done)$('#result div').innerHTML=lost?icon('close')+'配送失敗':icon('check')+'配送完了！';
    $('#result').classList.toggle('lost',lost);
    if(done)$('#result span').textContent='配送時間 '+clock(game.time)+'　再計画 '+game.replans+'回';
    world.classList.toggle('placing',!!tool);
    for(const btn of tools){
      const k=btn.dataset.tool, undo=k==='bridge'?!game.bridge:k==='block'&&!!game.block;
      btn.disabled=done;
      btn.classList.toggle('changed',undo);
      btn.setAttribute('aria-pressed',k===tool?'true':'false');
      if(k==='enemy'){
        btn.querySelector('span').textContent=(tool===k?'配置完了':'敵を配置')+' '+game.enemies.length+'/'+DeliveryEngine.maxEnemies;
        continue;
      }
      btn.querySelector('span').textContent=k===tool?'キャンセル':k==='bridge'?(undo?'橋を直す':'橋を壊す'):options[k][undo?2:0];
    }
    $('#blockAxis').hidden=tool!=='block';
    $('#instructions').textContent=tool==='enemy'?'＋で追加、敵を押して撤去。配置完了で戻る':tool==='block'?'向きを選び、中心の「＋」を押してください':tool?'道の「＋」を選んでください':done?'「もう一度」で再挑戦できます':'マップに変化を起こして計画を変えよう';
    updatePlan();updateMeter();
  }
  function updateMeter(){
    const timer=$('#timer time'), text=clock(game.time);
    if(timer.textContent!==text)timer.textContent=text;
    if($('#hp').textContent!==String(game.hp))$('#hp').textContent=game.hp;
    $('#pack').classList.toggle('danger',game.hp<=30);
    const item=game.carrying?'物資 1/1':game.wood?'木材 1/1':game.stash?'仮置き中 0/1':'空き 0/1';
    if($('#item').textContent!==item)$('#item').textContent=item;
    const bar=$('.bar');
    if(bar)bar.style.width=game.progress*100+'%';
  }
  function togglePlay(){
    if(pins.active)pins.finish();
    if(tool==='enemy'){
      selectTool('enemy');
      if(running)return;
    }
    if(tool||dialogOpen())return;
    if(game.delivered||game.hp===0)reset();
    running=!running;
    if(running&&!game.time)add('配送を開始しました');
    if(!running)add('一時停止しました');
    else if(game.time)add('配送を再開しました');
    render();
  }
  function intervene(type,x,y){
    const args=type==='block'&&x!=null?[type,x,y,blockAxis]:[type,x,y];
    const error=game.intervene(...args);
    if(error){toast(type==='enemy'&&game.enemies.length>=DeliveryEngine.maxEnemies?error:error+'　道の「＋」を選択',true);return}
    if(!game.time)setup.push(args);
    hover=null;readEvents('notice');
    if(tool==='enemy'){
      schedule=game.plan.slice();
      toast(enemyHint(),true);
      render();return;
    }
    tool=null;
    schedule=game.plan.slice();
    if(!schedule.length)toast('経路なし　通行止めや橋を確認してください',true);
    else {
      const change=game.plan.find(a=>['fight','repair'].includes(a.kind)||a.label==='浅瀬を渡る');
      const desc=game.fleeing?'荷物を持って逃走':change?{repair:'木材で橋を修理',move:'南の浅瀬を経由',fight:'敵と交戦'}[change.kind]:game.plan[0].label;
      toast('再計画　'+desc);
      explainRoute();
      add('新しいプラン　'+game.plan.map(a=>a.label).join(' → '));
    }
    render();
  }
  const enemyHint=()=>game.enemies.length>=DeliveryEngine.maxEnemies?'上限の3体です　敵を押して撤去':'＋で追加　敵を押して撤去';
  function selectTool(k){
    if(pins.active)pins.finish();
    hover=null;toast('');
    if(tool===k){tool=null;render();return}
    if(k==='bridge'||(k==='block'&&game.block)){intervene(k);return}
    tool=k;toast(k==='enemy'?enemyHint():options[k][1]+'を道の「＋」から選択',true);
    render();
    if(world.getBoundingClientRect().top<0)world.scrollIntoView({block:'center',behavior:'smooth'});
  }
  function point(e){
    const rect=world.getBoundingClientRect();
    const x=(e.clientX-rect.left)*world.width/rect.width,y=(e.clientY-rect.top)*world.height/rect.height;
    let best=null, dist=15;
    for(const cell of map.tiles){
      const d=Math.hypot(x-(16*(cell.x+8)+8),y-(16*(cell.y+4)+8));
      if(d<dist){best=cell;dist=d}
    }
    return best;
  }
  world.addEventListener('pointermove',e=>{if(tool)hover=point(e)});
  world.addEventListener('pointerleave',()=>{hover=null});
  world.onclick=e=>{
    if(!tool)return;
    if(tool==='enemy'){
      const rect=world.getBoundingClientRect();
      const x=(e.clientX-rect.left)*48/rect.width-8.5,y=(e.clientY-rect.top)*28/rect.height-4.5;
      const target=game.enemies.find(q=>Math.abs(q.x-x)<.5&&Math.abs(q.y-y)<.5);
      if(target){intervene('remove',target.id);return}
    }
    const p=point(e);
    if(p)intervene(tool,p.x,p.y);
    else toast('道の「＋」を選んでください',true);
  };
  tools.forEach(btn=>btn.onclick=()=>selectTool(btn.dataset.tool));
  for(const button of axisButtons)button.onclick=()=>{
    blockAxis=button.dataset.axis;
    for(const b of axisButtons)b.setAttribute('aria-pressed',String(b===button));
    toast('3マスの中心を道の「＋」から選択',true);
  };
  for(const button of costModes)button.onclick=()=>{
    if(mode===button.dataset.cost)return;
    mode=button.dataset.cost;
    reset(setup);
  };
  $('#compare').onclick=()=>CostComparison.open();
  $('#weightsInfo').onclick=()=>dialog('cost');
  $('#play').onclick=togglePlay;
  $('#reset').onclick=()=>reset();
  all('[data-speed]').forEach(btn=>btn.onclick=()=>{
    rate=Number(btn.dataset.speed);
    all('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
  });
  $('#route').onclick=()=>{pins.finish();showPath=!showPath;render();$('#route').setAttribute('aria-checked',String(showPath))};
  $('#expand').onclick=()=>{
    const zoom=document.body.classList.toggle('zoom'),btn=$('#expand');
    btn.innerHTML=icon(zoom?'shrink':'expand');btn.title=zoom?'元の大きさに戻す':'マップを拡大';btn.setAttribute('aria-label',btn.title);
  };
  function dialog(mode){
    all('#catalog .selected').forEach(el=>el.classList.remove('selected'));
    $('#modalTitle').textContent={cost:'計画のルール',history:'行動ログ',catalog:'配達員の行動一覧（全22種）'}[mode];
    $('#rules').hidden=mode!=='cost';
    $('#catalog').hidden=mode!=='catalog';
    $('#history').hidden=mode!=='history';
    if(mode==='history')$('#history').replaceChildren(...log.map(logRow));
    if(mode==='cost')CostComparison.showWeights(game);
    modal.showModal();$('.dialogBody').scrollTop=0;
  }
  $('#actions').onclick=()=>dialog('catalog');
  $('#logOpen').onclick=()=>dialog('history');
  $('#dismiss').onclick=()=>modal.close();
  modal.onclick=e=>{if(e.target===modal)modal.close()};
  document.addEventListener('keydown',e=>{
    if(dialogOpen())return;
    if(e.repeat)return;
    if(e.key==='Escape'){
      if(tool)selectTool(tool);
      else if(document.body.classList.contains('zoom'))$('#expand').click();
    }else if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();togglePlay()}
  });
  let last=performance.now(),lastPaint=0;
  function frame(t){
    const dt=Math.min(.12,(t-last)/1000);last=t;
    if(pins.active&&!dialogOpen()&&!document.hidden){
      pins.tick(dt);
      if(!pins.active)render();
    }else if(playing()){
      const current=game.plan[0],replans=game.replans,pursuing=game.pursuing;
      const count=game.enemies.length;
      pending+=dt*rate;
      while(pending>=DeliveryEngine.tick){
        game.update(DeliveryEngine.tick);
        pending-=DeliveryEngine.tick;
        if(game.replans!==replans){pending=0;break}
      }
      if(game.routeError&&running){
        running=false;schedule=[];toast(game.routeError);render();
      }
      readEvents();
      if(game.replans!==replans){
        schedule=game.plan.slice();
        if(game.fleeing)toast('荷物を持ったまま逃走！');
        else if(game.unloading)toast('敵が接近！　荷物を置いて応戦');
      }
      if(current?.kind==='unload'&&game.fighting)toast('');
      if(game.replans!==replans||game.plan[0]!==current||count!==game.enemies.length||game.status==='lost'||pursuing!==game.pursuing){
        if(game.status==='lost'||game.delivered){running=false;toast('')}
        render();
      }else updateMeter();
    }
    if(!pins.active&&$('#status').textContent==='再計画中')render();
    if(!dialogOpen()&&t-lastPaint>30){
      map.draw(game,t/1000,{showPath,playing:playing(),tool,hover,blockAxis});lastPaint=t;
    }
    requestAnimationFrame(frame);
  }
  reset();
  requestAnimationFrame(frame);
})();
