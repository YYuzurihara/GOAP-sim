// Discrete planning and continuous playback share the same action effects.
(() => {
  'use strict';

  // Three lanes share the same tile definitions as the canvas and placement UI.
  const roadLines = [];
  function rect(x1,y1,x2,y2) {
    for(let y=y1;y<=y2;y++)roadLines.push([[x1,y],[x2,y]]);
  }
  rect(4,9,6,14);
  rect(5,9,22,11);
  rect(10,5,12,17);
  rect(20,7,22,17);
  rect(21,7,27,9);
  rect(11,16,21,18);
  rect(-5,9,5,11);
  rect(-5,9,-3,18);
  rect(-4,16,6,18);
  rect(4,14,6,17);
  rect(27,7,35,9);
  rect(32,7,34,18);
  rect(21,16,34,18);
  rect(26,9,28,13);
  rect(21,12,28,14);
  const start = { x: -4, y: 17 }, depot = { x: 5, y: 9 };
  const base = { x: 34, y: 7 }, timber = { x: 11, y: 5 };
  const banks = [13,18].flatMap(x=>[10,9,11].map(y=>({x,y})));
  const speed = 1.45, range = 3.5, playerRange=4, enemyMax = 60;
  const key = p => p.x + ',' + p.y;
  const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;
  const distance = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const overRiver = p => p.x > 13 && p.x < 18;
  const crossing = p => overRiver(p) ? (p.y < 14 ? 10 : 17) : 0;
  const inRange = (p,e,r) => !!e && (p.x-e.x)**2+(p.y-e.y)**2<=r*r+1e-10;
  const danger = (p,e) => inRange(p,e,playerRange);
  const enemyCanHit = (p,e) => inRange(p,e,range);
  const roads = new Map();
  for(const [[a,y],[b]] of roadLines)for(let x=a;x<=b;x++)roads.set(key({x,y}),{x,y});
  const adjacent = p => [
    { x: p.x+1, y:p.y }, { x:p.x, y:p.y-1 },
    { x: p.x-1, y:p.y }, { x:p.x, y:p.y+1 }
  ].filter(q=>roads.has(key(q)));
  const neighbors = new Map([...roads].map(([k,p])=>[k,adjacent(p)]));
  const blockTiles = (x,y,axis) => [-1,0,1].map(d=>axis==='vertical'?{x,y:y+d}:{x:x+d,y});
  const blocked = (s,p) => s.block && s.block.tiles.some(tile=>same(tile,p));
  const occupied = (s,p) => same(p,s.cargo)||same(p,s.stash)||same(p,timber)||blocked(s,p);
  // Only search costs are weighted. Action timings, physics and replan
  // triggers are independent of the evaluator. A unit vector is the original.
  const fixedWeights=Object.freeze({near:1,ford:1,fight:1,escape:1,exposure:1});
  function travelCost(a,b,w,enemies){
    let movement=distance(a,b);
    if(w.near!==1&&enemies.length){
      // Interpolate the per-tile movement price between the detection
      // boundary (8) and contact (4), using the projected enemies in this node.
      let d2=64;
      for(const e of enemies)d2=Math.min(d2,(e.x-b.x)**2+(e.y-b.y)**2);
      const proximity=Math.min(1,(8-Math.sqrt(d2))/4);
      movement*=1+(w.near-1)*proximity;
    }
    return movement+(a.y>=16 && (a.x<15.5)!==(b.x<15.5) ? 9*w.ford : 0);
  }

  // Each route is either safe, or assumes combat on first entering enemy range.
  // Dijkstra accounts for the slow ford and fractional starting position.
  function routes(s, excluded, safe, w) {
    const paths=new Map(), queue=[];
    function visit(p,from,cost){
      const k=key(p);
      if(!roads.has(k)||occupied(s,p)||safe&&s.enemies.some(e=>danger(p,e))||
         s.avoided?.some(e=>danger(p,e))||
         crossing(p)===excluded||!s.bridge&&crossing(p)===10||
         (paths.get(k)?.cost??Infinity)<=cost)return;
      const node={p,from,cost};
      queue.push(node);paths.set(k,node);
    }
    if(safe&&s.enemies.some(e=>danger(s.pos,e)))return paths;
    for(const round of [Math.floor,Math.ceil]){
      const p={x:round(s.pos.x),y:round(s.pos.y)};
      visit(p,null,travelCost(s.pos,p,w,s.enemies));
    }
    while(queue.length){
      queue.sort((a,b)=>a.cost-b.cost);
      const n=queue.shift();
      if(paths.get(key(n.p))!==n)continue;
      for(const q of neighbors.get(key(n.p)))visit(q,n,n.cost+travelCost(n.p,q,w,s.enemies));
    }
    return paths;
  }

  // The single load field is null, 'cargo', or 'wood'. Interact with
  // objects from the neighboring tile; never stand on a grounded item.
  const actions={
    pickup:{
      label:'物資を積む',cost:2,log:'物資を積みました',
      can:s=>s.cargo&&!s.load&&!s.staged, targets:s=>adjacent(s.cargo),
      travel:s=>same(s.cargo,depot)?'倉庫へ移動':'物資へ移動',
      effects:()=>({cargo:null,load:'cargo'})
    },
    deliver:{
      label:'物資を届ける',cost:2,log:'拠点に物資を届けました',
      can:s=>s.load==='cargo',targets:()=>[base],travel:()=>'拠点へ移動',
      effects:()=>({delivered:true,load:null})
    },
    drop:{
      label:'物資を仮置き',cost:1,log:'木材を運ぶため、物資を道端に置きました',
      can:s=>s.load==='cargo'&&!s.bridge,
      targets:s=>[11,10].map(x=>({x,y:10})).filter(p=>{
        const spot={x:p.x,y:11};
        return !blocked(s,p)&&!blocked(s,spot)&&!s.enemies.some(q=>same(q,spot));
      }),
      travel:()=>'仮置き場へ移動',
      effects:p=>({load:null,cargo:{x:p.x,y:11},staged:true})
    },
    gather:{
      label:'木材を集める',cost:2,log:'木材を集めました',
      can:s=>!s.bridge&&!s.load,targets:()=>adjacent(timber),travel:()=>'木材置き場へ移動',
      effects:()=>({load:'wood'})
    },
    repair:{
      label:'橋を修理する',cost:3,log:'木材を使って橋を修理しました',
      can:s=>!s.bridge&&s.load==='wood',targets:()=>banks,travel:()=>'橋へ移動',
      effects:()=>({load:null,bridge:true,staged:false})
    },
    returnWood:{
      label:'木材を返す',cost:1,log:'使わない木材を置き場に戻しました',
      can:s=>s.load==='wood'&&!s.staged,targets:()=>adjacent(timber),
      travel:()=>'木材置き場へ移動',effects:()=>({load:null})
    }
  };
  const itemName = type => type==='wood'?'木材':'物資';
  const recoverStep = item => ({kind:'recover',item,label:itemName(item)+'を拾い直す',cost:1});
  const total = plan => plan.reduce((a,s)=>a+s.cost,0);
  const nearby = (p,enemies) => enemies.filter(e=>danger(p,e));
  const roundCost = n => Number.isFinite(n)? Math.round(n*10)/10 : '不可';
  function combatSteps(item,foes,w,penalty=0){
    const fight={kind:'fight',label:'敵と交戦',cost:9*w.fight*foes.length+penalty};
    return item ? [
      {kind:'unload',item,label:itemName(item)+'を置く',cost:1},
      fight,recoverStep(item)
    ] : [fight];
  }

  // Scan outward through threatened cells. The first safe cells on the
  // boundary are possible effects of the "escape with load" operator.
  // Entering a tile costs its terrain plus time exposed to each attacker.
  function escapeSeeds(game,excluded){
    const queue=[],best=new Map(),seeds=[];
    const {pos,load,cargo,enemies,bridge,block,weights:w}=game;
    // Do not immediately re-enter the threat we just sprinted away from.
    const avoided=nearby(pos,enemies);
    function push(p,prev){
      const k=key(p),from=prev?.p||pos;
      if(!roads.has(k)||occupied(game,p)||crossing(p)===excluded||
          !bridge&&crossing(p)===10||enemies.some(e=>nearTile(e,p)))return;
      const d=distance(from,p), n=nearby(p,enemies).length;
      const length=(prev?.length||0)+d;
      const cost=(prev?.cost??7*w.escape)+travelCost(from,p,w,enemies)+enemies.filter(e=>enemyCanHit(p,e)).length*d*.95*w.exposure;
      if((best.get(k)??Infinity)<=cost)return;
      best.set(k,cost);
      queue.push({p,cost,length,n,path:d?[...(prev?.path||[pos]),p]:[pos]});
    }
    for(const round of [Math.floor,Math.ceil])push({x:round(pos.x),y:round(pos.y)});
    while(queue.length){
      queue.sort((a,b)=>a.cost-b.cost);
      const cur=queue.shift();
      if(cur.cost>best.get(key(cur.p)))continue;
      if(!cur.n&&cur.length>0){
        const action={kind:'escape',label:itemName(load)+'を持って逃走',
          path:cur.path,length:cur.length,cost:cur.cost};
        seeds.push({s:{pos:cur.p,load,cargo,enemies,bridge,block,avoided},plan:[action],cost:action.cost});
      }else{
        for(const q of neighbors.get(key(cur.p)))push(q,cur);
      }
    }
    return seeds;
  }

  // Compare complete GOAP plans, including the steps left AFTER the encounter.
  // A high risk of losing all HP increases the cost of standing one's ground.
  function planFrom(game,excluded,record=false){
    const close=nearby(game.pos,game.enemies);
    const threats=game.enemies.filter(e=>close.includes(e) ||
      (close.length&&e.alert&&Math.hypot(e.x-game.pos.x,e.y-game.pos.y)<=range+4));
    // Rough estimate of incoming fire, including pursuers two seconds away.
    const damage=threats.reduce((sum,e)=>sum+14*Math.max(1,Math.ceil(e.hp/15)-(game.load?0:1)),0);
    const dangerCost=damage>=game.hp?20:0;
    const prefix=close.length?combatSteps(game.load,close,game.weights,dangerCost):[];
    if(game.stash)prefix.push(recoverStep(game.stash.item));
    const after={
      ...game,enemies:game.enemies.filter(e=>!close.includes(e)),
      load:game.stash?.item??game.load,
      cargo:game.stash?.item==='cargo'?null:game.cargo,
      stash:null
    };
    const rest=search(after,excluded);
    const combat=prefix.concat(rest);
    if(close.length&&game.load){
      const escape=search(game,excluded,escapeSeeds(game,excluded));
      const a=rest.length?total(combat):Infinity,b=escape.length?total(escape):Infinity;
      const chosen=b<a?'escape':'fight';
      if(record){
        game.decision={fight:roundCost(a),escape:roundCost(b),choice:chosen==='escape'?'逃走':'交戦',
          hp:game.hp,count:threats.length,risky:!!dangerCost,time:game.time};
      }
      if(chosen==='escape')return escape;
    }
    if(excluded&&!rest.length)return [];
    if(close.length)prefix[0].resolved=true;
    return combat;
  }

  const nearTile=(p,q)=>!!p&&distance(p,q)<1-1e-8;
  function dropSpot(game){
    // Prefer the tile behind the courier, away from the incoming attacker.
    const anchor={x:Math.round(game.pos.x),y:Math.round(game.pos.y)};
    const free=p=>!occupied(game,p)&&!nearTile(game.pos,p)&&
      !game.enemies.some(e=>nearTile(e,p)||same(e.next,p))&&
      (game.bridge||crossing(p)!==10);
    const choices=adjacent(anchor).filter(free);
    if(!choices.length){
      // At a road corner all cardinal neighbors can be occupied.
      for(const p of roads.values())if(free(p))choices.push(p);
    }
    const score=p=>distance(game.pos,p)*3-Math.min(8,...game.enemies.map(e=>distance(p,e)))+(p.y<game.pos.y?2:0);
    return choices.sort((a,b)=>score(a)-score(b))[0];
  }

  // Follow the shortest walkable route to the courier's current road cell.
  // Only commit to one edge, so the enemy can turn as the target moves.
  function chaseTarget(g,enemy){
    const queue=[{p:enemy,first:null}],seen=new Set([key(enemy)]);
    for(const {p,first} of queue){
      if(distance(p,g.pos)<=.5+1e-8)return first;
      for(const q of neighbors.get(key(p))){
        if(!first&&g.enemies.some(e=>e!==enemy&&(nearTile(e,q)||same(e.next,q))))continue;
        if(seen.has(key(q))||occupied(g,q)||!g.bridge&&crossing(q)===10)continue;
        seen.add(key(q));
        queue.push({p:q,first:first||q});
      }
    }
    return null;
  }

  function travelSteps(s,node,label,w){
    const path=[];
    for(;node;node=node.from)path.push(node.p);
    path.reverse();
    if(!same(path[0],s.pos))path.unshift(s.pos);
    const steps=[];
    let start=0,enemies=s.enemies;
    function append(end,text){
      if(end<=start)return;
      const points=path.slice(start,end+1);
      const length=end-start-1+distance(points[0],points[1]);
      const cost=points.slice(1).reduce((c,q,i)=>c+travelCost(points[i],q,w,s.enemies),0);
      steps.push({kind:'move',label:text,path:points,length,cost});
      start=end;
    }
    for(let i=0;i<path.length;i++){
      if(i&&overRiver(path[i-1])&&!overRiver(path[i]))
        append(i,crossing(path[i-1])===10?'橋を渡る':'浅瀬を渡る');
      const foes=nearby(path[i],enemies);
      if(foes.length){
        append(i,'敵に接近');
        steps.push(...combatSteps(s.load,foes,w));
        enemies=enemies.filter(e=>!foes.includes(e));
      }
    }
    append(path.length-1,label);
    return {steps,enemies};
  }

  // GOAP: expand the least expensive symbolic state first. The staged flag
  // prevents picking up a just-dropped box before completing the repair.
  function search(game,excluded,seeds) {
    const {pos,cargo,load,bridge,enemies,block}=game;
    const frontier=seeds??[{s:{pos,cargo,load,bridge,enemies,block},cost:0,plan:[]}];
    const expanded=new Set(),cache=new Map();
    while(frontier.length){
      frontier.sort((a,b)=>a.cost-b.cost);
      const {s,cost,plan}=frontier.shift();
      if(s.delivered)return plan;
      const routeKey=[key(s.pos),s.cargo&&key(s.cargo),s.bridge,s.enemies.map(e=>e.id).join(",")].join('/');
      const id=[routeKey,s.load,!!s.staged].join('/');
      if(expanded.has(id))continue;
      expanded.add(id);
      if(!cache.has(routeKey)){
        const options=[routes(s,excluded,false,game.weights)];
        if(s.enemies.length)options.push(routes(s,excluded,true,game.weights));
        cache.set(routeKey,options);
      }
      for(const [kind,op] of Object.entries(actions)){
        if(!op.can(s))continue;
        for(const target of op.targets(s)){
          for(const paths of cache.get(routeKey)){
            const node=paths.get(key(target));
            if(!node)continue;
            const {steps,enemies}=travelSteps(s,node,op.travel(s),game.weights);
            const effects=op.effects(target);
            steps.push({kind,label:op.label,cost:op.cost,effects});
            frontier.push({
              s:{...s,pos:target,enemies,...effects},
              cost:cost+steps.reduce((total,step)=>total+step.cost,0),
              plan:plan.concat(steps)
            });
            if(enemies.length===s.enemies.length)break;
          }
        }
      }
    }
    return [];
  }

  function walk(game, path, amount) {
    while (path.length > 1) {
      const [from, to] = path;
      // A stale path must never lead the courier onto a collapsed bridge.
      if(!game.bridge && crossing(to)===10){
        game.pos=from;
        game.rejectRoute('崩落した橋には進めません');
        return false;
      }
      const d = distance(from, to);
      if (amount < d) {
        const t = amount / d;
        path[0] = { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) };
        break;
      }
      amount -= d;
      path.shift();
    }
    game.pos = path[0];
    return true;
  }

  const arrivals = {
    '仮置き場へ移動':'仮置き場に着きました', '倉庫へ移動': '倉庫に到着しました', '物資へ移動': '物資を見つけました',
    '木材置き場へ移動': '木材置き場に到着しました', '拠点へ移動': '拠点に到着しました',
    '橋へ移動': '橋に到着しました', '敵に接近': '敵に接近しました',
    '橋を渡る': '橋を渡りました', '浅瀬を渡る': '浅瀬を渡りました'
  };

  const maxEnemies=3, tick=.05;
  const makeEnemy=(id,x,y)=>({id,x,y,hp:enemyMax,alert:false,restUntil:0,fireIn:.38,next:null});

  class Game {
    constructor({enemies=[{x:22,y:9}],hp=100,bridge=true,costModel=null}={},confirmCrossings=false) {
      if(enemies.length>maxEnemies)throw new RangeError('敵は3体までです');
      Object.assign(this, {
        pos: { ...start }, cargo: { ...depot }, load: null, delivered: false,
        bridge, enemies:enemies.map(({x,y},i)=>makeEnemy(i+1,x,y)),nextId:enemies.length+1,
        decision:null,block:null,
        costModel,confirmCrossings,routeDecision:null,routeError:null,
        stash:null,nextChase:tick,hp,shots:[],hits:[],hitsTaken:0,autoIn:.55,
        time: 0, replans: 0, counts:{contact:0,crossing:0,edit:0}, events: [], progress: 0, status: 'active'
      });
      this.weights=this.costModel?.(this,'初回の計画')??fixedWeights;
      this.plan = planFrom(this);
      this.log('倉庫から拠点までの配送計画を作成しました');
    }

    log(text) {
      this.events.push({ time: this.time, text });
    }

    // For the log only. From the west bank, solve the same delivery task
    // twice with one crossing excluded to show the player the tradeoff.
    compareRoutes() {
      if (this.pos.x > 13 || !this.plan.length) return null;
      const cost = steps => steps.length
        ? Math.round(10 * steps.reduce((sum, s) => sum + s.cost, 0)) / 10
        : null;
      // The preview compares alternatives at the current plan's prices.
      const current={...this};
      return { bridge: cost(planFrom(current, 17)), ford: cost(planFrom(current, 10)) };
    }

    get carrying(){return this.load==='cargo'}
    get wood(){return this.load==='wood'}
    get close(){return nearby(this.pos,this.enemies)}
    get attackers(){return this.enemies.filter(e=>enemyCanHit(this.pos,e))}
    get target(){
      return this.close.sort((a,b)=>a.hp-b.hp||distance(this.pos,a)-distance(this.pos,b))[0];
    }
    get pursuing(){return this.status==='active'&&this.enemies.some(e=>e.alert&&!enemyCanHit(this.pos,e))}
    get unloading(){return this.plan[0]?.kind==='unload'}
    get fleeing(){return this.plan[0]?.kind==='escape'}
    get fighting(){return this.status==='active'&&this.plan[0]?.kind==='fight'&&!this.load&&!!this.target}

    replan(reason,category='contact'){
      this.decision=null;
      this.weights=this.costModel?.(this,reason)??fixedWeights;
      this.plan=planFrom(this,undefined,true);
      this.status=this.plan.length?'active':'waiting';
      this.progress=0;
      this.replans++;
      this.counts[category]++;
      this.log(reason+(this.plan.length?'。計画を更新しました':'。経路がなく待機中です'));
      if(this.decision){
        const d=this.decision;
        this.log('HP '+d.hp+'・近くの敵 '+d.count+'体'+(d.risky?'（交戦リスク大）':'')+
          '　交戦 '+d.fight+' ／ 逃走 '+d.escape+' → '+d.choice);
      }
    }

    // Expand the crossing already selected by GOAP into concrete steps.
    commitRoute(action){
      if(action==='repair'&&this.bridge){
        this.rejectRoute('橋が健在のため修理を開始できません');
        return;
      }
      this.weights=this.costModel?.(this,'渡河の確定・'+this.routeDecision.label)??fixedWeights;
      this.plan=planFrom({...this,bridge:action!=='repair'},action==='ford'?10:17);
      this.progress=0;
      this.replans++;
      this.counts.crossing++;
      if(!this.plan.length)this.rejectRoute('選んだ渡河方法で経路を作れません');
      else this.status='active';
    }

    rejectRoute(reason){
      this.routeError=reason;
      this.plan=[];
      this.status='waiting';
      this.progress=0;
      this.log(reason+'。配送を停止しました');
    }

    routePoint(cause){
      if(!this.confirmCrossings||!this.carrying||this.pos.x>13||this.stash||this.close.length)return;
      if(this.routeDecision?.action==='repair'&&cause==='pickup'&&this.bridge)return;
      let action;
      if(this.plan.some(step=>step.kind==='repair'))action='repair';
      else for(const step of this.plan){
        const river=step.path?.find(p=>p.x>=14&&p.x<=17);
        if(river){action=crossing(river)===10?'bridge':'ford';break}
      }
      if(!action)return;
      const label={bridge:'橋を渡る',repair:'修理して渡る',ford:'浅瀬を渡る'}[action];
      this.routeDecision={action,label,bridge:this.bridge,time:this.time};
      this.log('GOAP → '+label);
      this.commitRoute(action);
    }

    chase(){
      for(const e of this.enemies){
        if(!e.alert&&this.time>=e.restUntil&&Math.hypot(e.x-this.pos.x,e.y-this.pos.y)<=8){
          e.alert=true;
          this.log('敵 '+e.id+' が追跡を開始しました');
        }
        if(e.alert&&!enemyCanHit(this.pos,e)){
          e.next??=chaseTarget(this,e);
          if(e.next){
            const d=distance(e,e.next);
            if(d<=.100001){
              e.x=e.next.x;e.y=e.next.y;e.next=null;
            }else{
              e.x+=(e.next.x-e.x)*.1/d;
              e.y+=(e.next.y-e.y)*.1/d;
            }
          }
        }
      }
      if(this.fleeing)return;
      if(this.close.length&&!this.unloading&&!this.fighting){
        this.replan('敵が射程内に入りました');
      }
    }

    putDown(){
      const p=dropSpot(this);
      this.stash={...p,item:this.load};
      if(this.carrying)this.cargo={...p};
      this.log(itemName(this.load)+'を置きました。射撃可能です');
      this.load=null;
    }

    recover(){
      const item=this.stash.item;
      if(item==='cargo')this.cargo=null;
      this.load=item;
      this.stash=null;
      this.log(itemName(item)+'を拾い直しました');
    }

    shoot(source,damage,enemy=this.target){
      if(source!=='courier'&&source!=='enemy')return;
      const hostile=source==='enemy';
      if(!enemy||!inRange(this.pos,enemy,hostile?range:playerRange)||(!hostile&&(!this.fighting||this.load)))return;
      const from=hostile?enemy:this.pos,to=hostile?this.pos:enemy;
      this.shots.push({source,damage,id:enemy.id,from:{x:from.x,y:from.y},
        to:{x:to.x,y:to.y},start:this.time,end:this.time+.27});
    }

    // Simultaneous enemies have separate fire timers. Projectiles are bound
    // to a target ID, so a kill never transfers damage to the next enemy.
    battle(dt,attackers){
      if(this.fighting){
        this.autoIn-=dt;
        if(this.autoIn<=0){this.shoot('courier',15);this.autoIn+=1.18}
      }
      for(const e of attackers){
        e.fireIn-=dt;
        if(e.fireIn<=0){this.shoot('enemy',14,e);e.fireIn+=1.42}
      }
      while(this.shots.length&&this.shots[0].end<=this.time){
        const shot=this.shots.shift(),hostile=shot.source==='enemy';
        const e=this.enemies.find(q=>q.id===shot.id);
        if(!hostile&&!e)continue;
        this.hits.push({...shot,time:this.time});
        this.hits=this.hits.slice(-12);
        if(hostile){
          this.hitsTaken++;
          this.hp=Math.max(0,this.hp-shot.damage);
        }
        else e.hp=Math.max(0,e.hp-shot.damage);
        this.log(hostile?'敵 '+shot.id+' から被弾　−14 HP':
          '自動射撃　敵 '+e.id+' −'+shot.damage+' HP');
        if(this.hp===0){
          this.status='lost';this.shots=[];this.log('配達員が倒れました');return;
        }
        if(!hostile&&e.hp===0){
          this.enemies=this.enemies.filter(q=>q!==e);
          this.log('敵 '+e.id+' を倒しました');
          if(!this.close.length&&this.plan[0]?.kind==='fight'){
            this.lastCompleted=this.plan.shift();this.progress=0;
            if(!this.plan.length)this.status='waiting';
          }
        }
      }
      if(this.fighting)this.progress=1-this.target.hp/enemyMax;
    }

    update(seconds) {
      if(!Number.isFinite(seconds)||seconds<=0||this.delivered||this.status==='lost')return;
      while(seconds>0&&this.status!=='lost'){
        if(this.enemies.length&&this.time>=this.nextChase-1e-9){
          this.nextChase+=tick;
          this.chase();
        }
        const step=this.plan[0];
        if((step?.kind==='fight'||this.unloading)&&!this.close.length){
          this.replan('敵の位置が変わりました');
          continue;
        }
        // A predicted contact is only a forecast. Compare alternatives at
        // the actual position with live HP and enemy positions.
        if(this.unloading&&!step.resolved){
          this.replan('荷物を運搬中に敵が接近しました');
          continue;
        }
        const attackers=this.attackers;
        const impact=this.shots.length?this.shots[0].end-this.time:Infinity;
        const slice=Math.min(seconds,this.enemies.length?this.nextChase-this.time:Infinity,
          ...attackers.map(e=>e.fireIn),this.fighting?this.autoIn:Infinity,impact);
        if(!step||this.fighting){
          this.time+=slice;seconds-=slice;this.battle(slice,attackers);continue;
        }
        const moving=step.kind==='move'||this.fleeing;
        const pace=this.fleeing?4:speed;
        const duration=moving?step.length/pace:Math.min(2,step.cost);
        const remaining=duration*(1-this.progress);
        const dt=Math.min(slice,remaining);
        this.time+=dt;seconds-=dt;
        this.battle(dt,attackers);
        if(this.hp<=0)break;
        const complete=dt>=remaining;
        if(moving&&!walk(this,step.path,complete?Infinity:dt*pace))break;
        if(!complete){this.progress+=dt/duration;continue}
        if(this.fleeing){
          // A successful sprint breaks pursuit temporarily. Enemies can
          // still shoot immediately if the courier doubles back into range.
          for(const e of this.enemies)if(e.alert&&!danger(this.pos,e)){
            e.alert=false;e.restUntil=this.time+6;
          }
          this.log('荷物を持ったまま走り抜けました');
        }
        else if(moving)this.log(arrivals[step.label]);
        else if(step.kind==='unload')this.putDown();
        else if(step.kind==='recover')this.recover();
        else{
          Object.assign(this,step.effects);
          this.log(actions[step.kind].log);
        }
        this.lastCompleted=this.plan.shift();this.progress=0;
        if(this.delivered){this.status='done';this.progress=1;break}
        if(!this.plan.length)this.status='waiting';
        if(step.kind==='pickup'||step.kind==='recover')this.routePoint(step.kind);
        if(this.routeError)break;
        if(this.fighting)this.log('射程内に敵を発見。交戦開始');
      }
    }

    validate(type,x,y,axis='vertical'){
      if(this.status==='lost')return '配達員が倒れました';
      if(this.delivered)return '配送が完了しています';
      if(type==='bridge')return '';
      if(type==='remove')return this.enemies.some(e=>e.id===x)?'':'敵を選んでください';
      if(!['cargo','block','enemy'].includes(type))return '操作を選択してください';
      if(x==null&&type==='block')return this.block?'':'取り除く対象がありません';
      if(type==='enemy'&&this.enemies.length>=maxEnemies)return '敵は最大'+maxEnemies+'体です。敵を選ぶと撤去できます';
      if(!Number.isInteger(x)||!Number.isInteger(y))return '道の上を選んでください';
      if(type!=='block')return this.validateTile(type,{x,y});
      if(!['vertical','horizontal'].includes(axis))return '通行止めの向きを選んでください';
      for(const tile of blockTiles(x,y,axis)){
        const error=this.validateTile(type,tile);
        if(error)return error;
      }
      return '';
    }

    validateTile(type,p){
      if(!roads.has(key(p)))return '道の上を選んでください';
      if(overRiver(p))return '橋や浅瀬には置けません';
      if(same(p,timber))return '木材置き場には置けません';
      if(distance(this.pos,p)<=.5)return '配達員のいる場所には置けません';
      if(this.enemies.some(e=>nearTile(e,p)||same(e.next,p))||occupied(this,p))return 'ほかの物がある場所には置けません';
      if(type!=='cargo'&&[depot,base].some(site=>same(site,p)))return '施設の上には置けません';
      return '';
    }

    valid(type,x,y,axis){return !this.validate(type,x,y,axis)}

    intervene(type,x,y,axis='vertical'){
      const error=this.validate(type,x,y,axis);
      if(error)return error;
      let reason;
      if(type==='bridge'){
        this.bridge=!this.bridge;
        reason=this.bridge?'橋が復旧しました':'橋が壊れました';
        if(!this.bridge){
          const bank=from=>[...roads.values()].filter(p=>p.y>=9&&p.y<=11&&!overRiver(p)&&
            !occupied(this,p)&&!nearTile(this.pos,p)&&!this.enemies.some(e=>nearTile(e,p)||same(e.next,p)))
            .sort((a,b)=>distance(a,from)-distance(b,from))[0];
          for(const e of this.enemies){
            if(crossing(e)===10||e.next&&crossing(e.next)===10)Object.assign(e,bank(e),{next:null});
          }
          if(crossing(this.pos)===10){
            this.pos=bank(this.pos);
            reason='橋が壊れ、配達員が岸に戻りました';
          }
          if(this.stash&&(crossing(this.stash)===10||distance(this.pos,this.stash)>2)){
            const spot=dropSpot(this);
            this.stash={...spot,item:this.stash.item};
            if(this.stash.item==='cargo')this.cargo={...spot};
            this.log('置いた荷物を岸に移しました');
          }
        }
      }else if(type==='enemy'){
        if(!this.enemies.length)this.nextChase=this.time+tick;
        const e=makeEnemy(this.nextId++,x,y);
        this.enemies.push(e);
        reason='敵 '+e.id+' が現れました';
      }else if(type==='remove'){
        this.enemies=this.enemies.filter(e=>e.id!==x);
        this.shots=this.shots.filter(s=>s.id!==x);
        reason='敵 '+x+' を撤去しました';
      }else if(type==='cargo'){
        this.cargo={x,y};
        if(this.carrying)this.load=null;
        if(this.stash?.item==='cargo')this.stash=null;
        reason='物資が移動しました';
      }else{
        this.block=x==null?null:{x,y,axis,tiles:blockTiles(x,y,axis)};
        reason=this.block?(axis==='vertical'?'縦':'横')+'3マスを通行止めにしました':'通行止めが解除されました';
      }
      this.routeError=null;
      const previous=this.plan[0],progress=this.progress;
      this.replan(reason,'edit');
      if(type==='bridge')this.routePoint('bridge');
      if(previous&&!['move','escape'].includes(previous.kind)&&previous.kind===this.plan[0]?.kind&&
         !(previous.kind==='pickup'&&type==='cargo'))this.progress=progress;
      return '';
    }
  }

  globalThis.DeliveryEngine={fixedWeights,roadLines,blockTiles,range,playerRange,enemyMax,maxEnemies,tick,create:options=>new Game(options),
    createSession:options=>new Game(options,true)};
})();
