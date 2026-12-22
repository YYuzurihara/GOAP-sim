// Both monitors display immutable observations captured by the actual model call.
(() => {
  'use strict';
  const costs=DeliveryCosts, history=document.querySelector('#policyHistory');
  const inputs=['敵数比','HP減少','積荷あり','橋崩落','敵→自分','敵→橋','敵→浅瀬','規制中','縦規制'];
  const binary=[2,3,7,8];
  const meanings=[
    '敵の数 ÷ 3','失ったHP ÷ 100','物資または木材を持っている','橋が壊れている',
    '配達員への敵の近さ','橋の中央への敵の近さ','浅瀬の中央への敵の近さ',
    '通行止めがある','通行止めが縦向き'
  ];
  const units=['1マス','渡河時','敵1体','開始時','1体・1マス'];
  const stamp=e=>e.time.toFixed(2)+'秒';
  function flash(node,name){
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      node.getAnimations().forEach(a=>a.cancel());
      node.animate(name==='input'?
        [{background:'#32736b'},{background:'#101b29'}]:
        [{background:'#2e7167',boxShadow:'inset 0 0 0 1px #70f4d3'},{background:'transparent'}],
        {duration:1450,easing:'ease-out'});
    }
  }
  function createView(root,detail=false){
    root.innerHTML=`
      <div class="inferenceHead">
        <strong><i></i> <b class="modelName">NN 推論</b> <span></span></strong>
        <button type="button" class="historyButton">履歴・詳細 ›</button>
      </div>
      <div class="inferenceEvent" aria-live="polite"><time></time><span></span></div>
      <div class="ioGrid">
        <section class="states"><div class="ioTitle">入力 <b>9</b><small>敵→地点 は敵の近さ</small></div>
          <div class="stateGrid"></div>
        </section>
        <section class="prices"><div class="ioTitle">出力 <b>5</b><small>コスト倍率　<span class="cool">下げる</span> ｜ 1倍 ｜ <span class="warm">上げる</span></small></div>
          <div class="priceGrid"></div>
        </section>
      </div>`;
    const find=s=>root.querySelector(s);
    if(detail)find('.historyButton').remove();
    find('.stateGrid').innerHTML=inputs.map((label,i)=>`
      <div class="observation" title="${meanings[i]}"><span>${detail?meanings[i]:label}</span><b></b></div>`).join('');
    find('.priceGrid').innerHTML=costs.labels.map((label,i)=>`
      <div class="price">
        <span>${label}</span>
        <div class="weightRail"><i></i></div><b></b>
        ${detail?'<small>'+units[i]+'　標準 '+costs.base[i]+' → <em></em></small>':''}
      </div>`).join('');
    const cells=[...root.querySelectorAll('.observation')],rows=[...root.querySelectorAll('.price')];
    return (entry,previous)=>{
      find('.inferenceHead span').textContent='推論'+entry.number+'回目';
      find('time').textContent=stamp(entry);
      find('.inferenceEvent span').textContent=entry.reason;
      find('.inferenceEvent').setAttribute('aria-label','推論'+entry.number+'回目 '+stamp(entry)+' '+entry.reason);
      cells.forEach((cell,i)=>{
        const value=entry.input[i], flag=binary.includes(i);
        const text=flag?String(value):value.toFixed(detail?4:2);
        cell.querySelector('b').textContent=text;
        cell.title=meanings[i]+'　'+(flag?(value?'はい':'いいえ'):value.toFixed(5));
        cell.classList.toggle('zero',value===0);
        if(previous&&value!==previous.input[i])flash(cell,'input');
      });
      rows.forEach((row,i)=>{
        const k=costs.keys[i], value=entry.output[k];
        const pct=Math.min(50,Math.abs(Math.log(value))*25);
        row.classList.toggle('warm',value>1);
        row.classList.toggle('cool',value<1);
        const bar=row.querySelector('i');
        bar.style.left=(value<1?50-pct:50)+'%';
        bar.style.width=pct+'%';
        const adjusted=(costs.base[i]*value).toFixed(2);
        row.querySelector('b').textContent='×'+value.toFixed(detail||Math.abs(value-1)<.005?3:2);
        if(detail)row.querySelector('em').textContent=adjusted;
        row.title=units[i]+'　'+costs.base[i]+' × '+value.toFixed(4)+' → '+adjusted;
      });
    };
  }

  const steps=document.querySelector('#traceSteps');
  const drawDetail=createView(document.querySelector('#traceDetail'),true);
  function open(trace,name){
    document.querySelector("#traceTitle").textContent=name+"の推論履歴";
    history.querySelector(".modelName").textContent=name;
    const choose=index=>{
      const buttons=[...steps.children];
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
      drawDetail(trace[index],trace[index-1]);
      buttons[index].scrollIntoView({block:'nearest',inline:'nearest'});
    };
    steps.replaceChildren(...trace.map((entry,i)=>{
      const b=document.createElement('button');
      b.textContent=entry.number+'回目　'+stamp(entry);
      b.title=entry.reason;
      b.onclick=()=>choose(i);
      return b;
    }));
    history.showModal();
    history.querySelector('.dialogBody').scrollTop=0;
    choose(trace.length-1);
  }
  document.querySelector('#closeTrace').onclick=()=>history.close();
  history.onclick=e=>{if(e.target===history)history.close()};

  function attach(root){
    const draw=createView(root);
    let trace,last;
    const showHistory=()=>open(trace,root.querySelector(".modelName").textContent);
    root.querySelector('.historyButton').onclick=showHistory;

    return {update(game){
      trace=costs.trace(game);
      const entry=trace?.at(-1);
      if(entry===last)return;
      last=entry;
      root.hidden=!entry;
      if(!entry)return;
      root.querySelector(".modelName").textContent=modelName(game);
      draw(entry,trace.at(-2));
      flash(root.querySelector('.inferenceHead'));
    }};
  }
  const modelName=game=>game.costModel===costs.initial?'学習前NN':'学習済みNN';
  function counter(button){
    let last;
    return game=>{
      const trace=costs.trace(game);
      if(last===trace.at(-1))return;
      last=trace.at(-1);
      button.onclick=()=>open(trace,modelName(game));
      button.textContent=modelName(game)+'・推論'+last.number+'回';
      flash(button);
    };
  }
  globalThis.PolicyMonitor={attach,counter};
})();
