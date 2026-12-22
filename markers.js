// Map a movement to its destination, and each subsequent operation to
// the place where the courier performs it. Paths are consumed in-place.
(() => {
  const pixel=p=>({x:136+p.x*16,y:72+p.y*16});
  function locate(game,offset){
    let point=game.pos;
    return game.plan.map((step,i)=>{
      if(step.path?.length)point=step.path.at(-1);
      return {step,n:offset+i+1,label:step.label,...pixel(point)};
    });
  }

  // Stack coincident actions in a row, then reserve nearby free space.
  function layout(list,size){
    const groups=new Map(),reserved=[];
    for(const p of list){
      const k=p.x+','+p.y;
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(p);
    }
    for(const group of groups.values()){
      const {x,y}=group[0],w=group.length*size;
      const mid=Math.max(w/2+4,Math.min(764-w/2,x));
      const down=y<270;
      let cy;
      for(let i=0;i<16;i++){
        cy=y+(down===!(i%2)?1:-1)*(size*1.22+Math.floor(i/2)*size);
        if(cy<65||cy>405)continue;
        if(!reserved.some(q=>Math.abs(q.y-cy)<size&&Math.abs(q.x-mid)<(q.w+w)/2))break;
      }
      reserved.push({x:mid,y:cy,w});
      group.forEach((p,i)=>{p.cx=mid+(i-(group.length-1)/2)*size;p.cy=cy});
    }
  }
  const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  function changes(before,after){
    const remaining=new Set(before),pairs=[];
    // Preserve recurring actions at the same position before matching moves.
    for(const exact of [true,false])for(const b of after){
      if(pairs.some(p=>p.b===b))continue;
      const a=[...remaining].filter(a=>a.label===b.label&&(!exact||dist(a,b)<.1))
        .sort((a,c)=>dist(a,b)-dist(c,b))[0];
      if(a){remaining.delete(a);pairs.push({a,b})}
    }
    // Bridge and ford are alternative locations for the same crossing.
    const crossing=p=>['橋を渡る','浅瀬を渡る'].includes(p.label);
    for(const b of after.filter(crossing)){
      const a=[...remaining].find(crossing);
      if(a&&!pairs.some(p=>p.b===b)){remaining.delete(a);pairs.push({a,b})}
    }
    const removed=Array.from(remaining,a=>({a,text:'削除　'+a.n+' '+a.label}));
    const kept=[],updates=[];
    for(const b of after){
      const a=pairs.find(p=>p.b===b)?.a;
      if(!a){updates.push({b,text:'追加　'+b.n+' '+b.label});continue}
      const move=dist(a,b)>.1;
      const changedPath=a.step.path?.slice(1).map(p=>p.x+','+p.y).join('/')!==
        b.step.path?.slice(1).map(p=>p.x+','+p.y).join('/');
      const slide=Math.hypot(a.cx-b.cx,a.cy-b.cy);
      if(!move&&a.n===b.n&&!changedPath&&slide<.1){kept.push(b);continue}
      const num=a.n===b.n?b.n:a.n+' → '+b.n;
      const type=move?'場所変更':changedPath?'経路変更':a.n!==b.n?'順番変更':'番号の整列';
      const label=a.label===b.label?b.label:a.label+' → '+b.label;
      updates.push({a,b,slide,text:type+'　'+num+' '+label});
    }
    const moves=updates.filter(e=>e.slide>1);
    return {kept,events:[...moves,...removed,...updates.filter(e=>!moves.includes(e))]};
  }
  class Markers{
    constructor(root,select,highlight){
      this.root=root;
      root.innerHTML='<svg viewBox="0 0 768 448" aria-hidden="true"></svg><div class="pinLayer"></div><div class="pinHint" hidden></div><div class="diffBar" hidden><span></span><button type="button">スキップ »</button></div>';
      this.svg=root.querySelector('svg');
      this.layer=root.querySelector('.pinLayer');
      this.hint=root.querySelector('.pinHint');
      this.bar=root.querySelector('.diffBar');
      this.bar.querySelector('button').onclick=()=>this.finish();
      this.select=select;this.highlight=highlight;
      this.clear();
    }
    clear(){
      this.game=null;this.items=[];this.last=null;this.active=false;
      this.bar.hidden=true;this.hint.hidden=true;this.layer.replaceChildren();this.svg.replaceChildren();
    }
    sync(g,animate=true){
      if(this.game!==g)this.clear();
      if(this.game===g&&this.count===g.replans&&this.head===g.plan[0])return;
      const changed=this.game===g&&this.count!==g.replans;
      const old=this.items;
      const offset=changed?0:Math.max(0,(old.find(p=>p.step===g.plan[0])?.n||1)-1);
      this.game=g;this.count=g.replans;this.head=g.plan[0];
      this.items=locate(g,offset);
      this.hint.hidden=true;
      this.size=Math.min(41,Math.max(25,16000/Math.max(1,this.root.clientWidth)));
      layout(this.items,this.size);
      if(!changed&&old.length){
        for(const item of this.items){
          const prior=old.find(p=>p.step===item.step);
          if(prior){item.cx=prior.cx;item.cy=prior.cy}
        }
      }
      this.finish();
      if(changed&&animate){
        const completed=old.findIndex(p=>p.step===g.lastCompleted);
        const diff=changes(old.slice(completed+1),this.items);
        if(diff.events.length){
          this.animate(diff);
          return diff.events.map(e=>e.text);
        }
      }
    }
    animate(diff){
      this.last=diff;
      this.elapsed=0;this.active=true;this.hint.hidden=true;
      this.index=0;
      this.tick(0);
    }
    finish(){
      this.active=false;this.last=null;this.bar.hidden=true;
      this.draw(this.items);
      this.highlight?.(null);
    }
    tick(dt){
      if(!this.active)return;
      this.elapsed+=dt;
      const {events,kept}=this.last;
      const i=this.index;
      const {a,b,text,slide}=events[i];
      const moving=slide>1;
      const duration=moving?Math.min(3.2,1.45+slide/145):.58;
      const start=moving ? .35:0, end=moving ? .55 : .18;
      if(this.elapsed>=start+duration+end){
        this.elapsed=0;
        if(++this.index===events.length)this.finish();
        else this.tick(0);
        return;
      }
      const t=Math.max(0,Math.min(1,(this.elapsed-start)/duration));
      const f=t*t*(3-2*t);
      const pin={...(t<1?a||b:b||a),tone:!a?'added':!b?'removed':'moving'};
      if(a&&b)for(const k of ['x','y','cx','cy'])pin[k]=a[k]+(b[k]-a[k])*f;
      pin.alpha=!a ? .2+.8*f : !b ? 1-.85*f : 1;
      this.bar.hidden=false;
      this.bar.firstChild.textContent=(i+1)+'/'+events.length+'　'+text;
      this.highlight?.(b?.n);
      this.draw([...kept,...events.map((e,j)=>j<i?e.b:j>i?e.a:null).filter(Boolean),pin]);
      if(moving){
        const radius=this.size/2;
        this.svg.insertAdjacentHTML('beforeend',
          '<circle class="origin" cx="'+a.cx+'" cy="'+a.cy+'" r="'+radius+'"/>'+
          '<circle class="destination" cx="'+b.cx+'" cy="'+b.cy+'" r="'+radius+'"/>'+
          '<line class="trail" x1="'+a.cx+'" y1="'+a.cy+'" x2="'+pin.cx+'" y2="'+pin.cy+'"/>');
      }
      if(a?.step.path){
        const route=a.step.path.map(p=>{const q=pixel(p);return q.x+','+q.y}).join(' ');
        this.svg.insertAdjacentHTML('afterbegin','<polyline class="oldRoute" points="'+route+'"/>');
      }
    }
    focus(n){
      const item=this.items.find(p=>p.n===n);
      this.hint.hidden=!item||this.active;
      if(item)this.hint.textContent=item.n+'　'+item.label;
      for(const btn of this.layer.children)btn.classList.toggle('linked',+btn.dataset.n===n);
      this.highlight?.(n);
    }
    draw(pins){
      this.svg.innerHTML=pins.map(p=>'<line x1="'+p.x+'" y1="'+p.y+'" x2="'+p.cx+'" y2="'+p.cy+'"/><circle cx="'+p.x+'" cy="'+p.y+'" r="3"/>').join('');
      const buttons=pins.map(p=>{
        const el=document.createElement('button');
        el.className='planPin '+(p.tone||(p===this.items[0]?'nextPin':''));
        el.textContent=p.n;el.dataset.n=p.n;
        el.setAttribute('aria-label',p.n+' '+p.label);
        el.style.cssText='left:'+p.cx/7.68+'%;top:'+p.cy/4.48+'%;width:'+(this.size-2)/7.68+'%;opacity:'+(p.alpha??1);
        el.disabled=this.active;
        el.onpointerenter=el.onfocus=()=>this.focus(p.n);
        el.onpointerleave=el.onblur=()=>this.focus(null);
        el.onclick=()=>this.select(p);
        return el;
      });
      this.layer.replaceChildren(...buttons);
    }
  }
  globalThis.PlanMarkers=Markers;
})();
