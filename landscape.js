// Original pixel tiles and scenery. One game cell is 16 x 16 art pixels.
(() => {
  const W=512, H=320, px=x=>Math.round(x*16+8);
  let c, seed=2197;
  const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  const int=(a,b)=>a+Math.floor(rand()*(b-a+1));
  const pick=a=>a[int(0,a.length-1)];
  function r(x,y,w,h,color){
    c.fillStyle=color; c.fillRect(Math.round(x),Math.round(y),w,h);
  }
  function oval(x,y,w,h,color){
    for(let j=-h;j<=h;j++){
      const d=Math.round(Math.sqrt(1-j*j/(h+.3)**2)*w);
      r(x-d,y+j,d*2+1,1,color);
    }
  }
  function stamp(x,y,rows,colors,size=1){
    rows.forEach((line,j)=>{for(let i=0;i<line.length;i++){
      const ch=line[i]; if(colors[ch])r(x+i*size,y+j*size,size,size,colors[ch]);
    }});
  }
  function canvas(w=W,h=H){
    const a=document.createElement('canvas');a.width=w;a.height=h;
    c=a.getContext('2d'); c.imageSmoothingEnabled=false;
    return a;
  }
  const ink='#35293a', timber='#723d2f', bark='#4d3431';
  function post(x,y,h=9){
    r(x-3,y-h,6,h+1,bark);r(x-2,y-h,4,h,'#ac663a');r(x-2,y-h,1,h-1,'#e49749');
    r(x-3,y-h-1,6,4,bark);r(x-2,y-h,4,2,'#ffce78');r(x,y-h+1,2,1,'#da9146');
  }
  function fence(x,y,n){
    r(x-3,y-1,n*14+7,4,'#598c44');
    for(const h of [3,8]){
      r(x,y-h,n*14,4,bark);r(x,y-h,n*14,2,'#c17a40');r(x,y-h,n*14,1,'#ffbc64');
    }
    for(let i=0;i<=n;i++)post(x+i*14,y,11);
  }
  function rock(x,y,s=1,wet=false){
    const colors=wet?['#256887','#387d92','#63999e','#a2ced0']:['#436045','#666e65','#9eaa91','#d4dbb8'];
    stamp(x-4*s,y-5*s,['..1111...','.133332..','.1322221.','12222111.','011111100','..00000..'],colors,s);
  }
  const palettes=[
    ['#1e4940','#21614a','#278052','#46a353','#77bf48','#bdd956'],
    ['#234e3c','#276445','#368748','#68af38','#9ace44','#d5e855'],
    ['#183f3e','#1a5c47','#237953','#369958','#5eb750','#9bd845'],
    ['#265235','#336e3f','#619737','#95bc39','#bdd544','#ece95d']
  ];
  function tuft(x,y,w,h,p,bright){
    oval(x,y,w+1,h+1,p[0]);oval(x,y,w,h,p[1]);
    oval(x,y-2,w-1,h-2,p[2]);
    oval(x-1,y-3,w-2,h-3,p[3]);
    for(let j=0;j<8;j++){
      const xx=int(-w+3,w-3), yy=int(-h+1,-2);
      if(xx*xx/w/w+yy*yy/h/h>1)continue;
      r(x+xx-1,y+yy,3,2,p[bright&&yy< -h/2?5:4]);
      r(x+xx-2,y+yy+1,2,2,p[4]);
    }
  }
  function tree(x,y,s,evergreen,p){
    oval(x+2,y-1,s+1,5,'#397448');oval(x,y-2,s-3,4,'#285738');
    r(x-4,y-17,8,17,'#433336');r(x-2,y-13,4,12,'#88502e');r(x-2,y-12,2,10,'#b87439');
    if(evergreen){
      for(let t=0;t<3;t++){
        const w=s-t*3, base=y-7-t*(s-3), ht=w+7;
        for(let j=0;j<=ht;j++){
          const d=Math.round(w*(j/ht)**1.27);
          const yy=base-ht+j;
          r(x-d-1,yy,d*2+3,3,p[0]);
          if(j>0)r(x-d,yy,d*2+1,1,p[j<ht*.48?3:2]);
          if(d>=2)r(x-d+1,yy,d,1,p[3]);
          if(d>1&&j<ht-2)r(x-d+1,yy,2,1,p[t==2?5:4]);
          if(d>=4)r(x+Math.floor(d*.65),yy,2,1,p[1]);
        }
        for(let a=-w+1;a<w;a+=3){
          const d=int(1,4);
          r(x+a-1,base-1,4,d,p[0]);r(x+a,base-2,2,d,p[1]);
          r(x+a,base-int(4,7),2,2,p[a<0?4:3]);
        }
      }
    }else{
      const k=Math.floor(s*.58);
      oval(x,y-s-6,s,s,p[0]);
      for(const [dx,dy] of [[-2,-.6],[.45,-.6],[-1,-.35],[-1.95,-1.3],[.1,-1.35],[-1,-1.9],[-.9,-1.13]]){
        tuft(x+Math.round((dx+1)*k),y-7+Math.round(dy*k),k+1,k,p,dy<-1);
      }
    }
  }
  const riverProfile=[[0,244,324],[28,244,313],[52,235,308],[85,218,295],[114,219,287],[150,224,288],[180,224,288],[206,216,287],[232,203,278],[247,208,277],[268,223,288],[282,224,290],[320,248,319]];
  function banks(y){
    y=Math.floor(y/3)*3;
    let i=1;while(riverProfile[i][0]<y)i++;
    const a=riverProfile[i-1],b=riverProfile[i],t=(y-a[0])/(b[0]-a[0]);
    return [1,2].map(k=>Math.round(a[k]*(1-t)+b[k]*t+1.65*Math.sin(y*.16+k)+.85*Math.cos(y*.32-k)));
  }
  function drawRiver(){
    for(let y=0;y<H;y++){
      const [l,b]=banks(y), w=b-l;
      r(l-4,y,w+8,1,'#a8cb57');
      r(l-2,y,w+4,1,'#528c47');
      r(l,y,w,1,'#805432');
      r(l+2,y,w-4,1,'#cb8944');
      r(l+4,y,w-8,1,'#fbd37b');
      r(l+6,y,w-12,1,'#97e7d4');
      r(l+8,y,w-16,1,'#4fcbcc');
      r(l+12,y,w-24,1,'#35b4cd');
      r(l+15+Math.round(Math.cos(y/7)*3),y,w-30,1,'#289ac4');
      if(y>260&&y<295)r(l+7,y,w-14,1,'#4fc6c7');
      if(rand()<.5)r(l+int(0,2),y,2,2,'#96572c');
      if(rand()<.5)r(b-int(1,4),y,2,2,'#91522d');
    }
    for(let i=0;i<360;i++){
      const y=int(0,319),[l,b]=banks(y),x=int(l+8,b-14);
      r(x,y,int(2,8),1,pick(['#66d8e3','#80e3e6','#44bddb','#2ea6cf','#258fc0']));
    }
    for(let i=0;i<28;i++){
      const y=int(2,319);if(Math.abs(y-168)<22||Math.abs(y-280)<13)continue;
      const [l,b]=banks(y),x=pick([l+int(4,12),b-int(4,12)]);
      rock(x,y,1,true);r(x-2,y+1,7,1,'#b6f3de');
    }
    for(const [x,y] of [[259,48],[268,52],[271,226],[241,128],[247,124],[224,236],[273,30]]){
      oval(x,y+1,4,2,'#24879c');oval(x,y,4,2,'#469e56');r(x-2,y-2,5,1,'#bde258');r(x-1,y,3,1,'#249997');
    }
  }
  function ground(lines){
    r(0,0,W,H,'#90c957');
    for(let i=0;i<670;i++){
      const x=int(0,W),y=int(0,H);
      const color=pick(['#82c258','#9cd052','#88c452','#96cd5a','#9ccf59']);
      for(let j=0;j<4;j++)oval(x+int(-9,9),y+int(-6,6),int(5,18),int(3,7),color);
    }
    for(let i=0;i<2300;i++){
      const x=int(0,W),y=int(0,H);
      const color=pick(['#76b84d','#62ac48','#acd95a','#bbdd64']);
      r(x,y,int(1,3),1,color);
      if(rand()<.38){r(x-1,y-2,1,2,color);r(x+2,y-2,1,2,color);}
    }
    // Rasterize the union of all walkable lanes, then roughen the edges.
    const tiles=[];
    lines.forEach(line=>line.slice(1).forEach(([x1,y1],i)=>{
      let [x,y]=line[i];
      for(;;){
        tiles.push([px(x),px(y)]);
        if(x===x1&&y===y1)break;
        x+=Math.sign(x1-x); y+=Math.sign(y1-y);
      }
    }));
    for(const [size,color] of [[12,'#75ae40'],[11,'#c6b35a'],[10,'#e7b966'],[9,'#f3cb7d']]){
      for(const [x,y] of tiles){
        oval(x,y,size,size,color);
        if(tiles.some(([u,v])=>u===x+16&&y===v))r(x,y-size,16,size*2+1,color);
        if(tiles.some(([u,v])=>u===x&&y+16===v))r(x-size,y,size*2+1,16,color);
        if(size!==12)continue;
        for(let j=0;j<12;j++)r(x+int(-14,14),y+int(-14,14),2,1,'#bfad52');
      }
    }
    for(const [x,y] of tiles){
      for(let j=0;j<17;j++){
        const dx=int(-9,9),dy=int(-9,9);
        r(x+dx,y+dy,int(1,4),int(1,2),pick(['#e5b567','#f8d78b','#f3c775','#efc072']));
      }
    }
    drawRiver();
    // The shallow ford remains usable even when the main bridge is out.
    for(let i=0;i<8;i++){
      const x=226+i*9,y=280+int(-2,2);
      oval(x,y+2,6,4,'#367e86');oval(x,y,5,4,'#867d68');
      oval(x,y-1,5,3,'#d6bb8d');r(x-3,y-3,6,1,'#ffe1a4');r(x-4,y+6,7,1,'#b2efe0');
    }
    for(const [x,y] of [[212,52],[218,114],[302,79],[300,205],[208,224],[237,309],[328,32],[295,251]]){
      for(let j=0;j<7;j++){
        let a=x+int(-5,6),h=int(5,12);
        r(a,y-h,1,h,'#548f37');r(a-1,y-h+2,1,4,'#86b832');
        if(j%3===0)r(a,y-h-4,2,5,'#a86535');
      }
    }
    for(const [x,y] of [[27,134],[126,116],[66,183],[108,191],[37,244],[112,262],[161,74],[146,167],[49,65],[307,95],[336,77],[322,205],[373,146],[410,178],[451,144],[480,207],[370,263],[149,292],[313,34]]){
      for(let j=0;j<8;j++){
        const a=x+int(-10,10),b=y+int(-6,6);
        r(a,b+1,1,3,'#519246');
        r(a-1,b,3,2,pick(['#fffcbd','#fffcd5','#ffdc4b','#ff9863']));r(a,b,1,1,'#ed9c36');
      }
    }
    for(const [x,y,s] of [[32,197,2],[42,199,1],[136,184,1],[308,134,2],[318,135,1],[380,212,2],[396,209,1],[200,24,2],[151,245,2],[140,249,1],[480,150,2],[44,72,1],[116,60,1],[422,258,2],[408,260,1]])rock(x,y,s);
    for(const [x,y,n] of [[24,149,1],[128,137,2],[304,151,2],[377,143,2],[452,119,2],[110,210,3],[373,241,3],[119,299,2],[144,103,1],[201,104,1]])fence(x,y,n);
    const trees=[];
    function grove(x,y,n,rows=1,dx=21){
      for(let i=0;i<rows;i++)for(let j=0;j<n;j++){
        const a=x+j*dx+int(-4,4)+(i%2)*6,b=y+i*19+int(-4,4);
        trees.push([a,b,int(12,17),rand()<.45,pick([palettes[0],palettes[0],palettes[1],palettes[2],palettes[2]])]);
        oval(a,b-5,20,10,'#679f40');
      }
    }
    grove(-5,4,10,2); grove(330,4,10,2);grove(-5,42,3,3);grove(111,46,3);grove(338,42,2);
    grove(-5,104,2,2);grove(-8,160,3);grove(0,188,1,4);grove(26,226,2);
    grove(-4,275,4,4);grove(76,310,4,2);grove(161,339,4);
    grove(124,230,2);grove(140,84,1);grove(497,51,2,6);
    grove(467,185,3,3);grove(407,218,2);grove(391,243,3);grove(460,251,4,4);
    grove(369,298,5,3);grove(305,337,4);
    for(const [x,y] of [[54,170],[121,179],[119,235],[149,224],[34,260],[165,54],[200,50],[199,144],[323,69],[309,89],[396,161],[463,128],[482,170],[376,232],[425,276],[144,268],[46,109],[198,315],[315,244],[238,26]]){
      tuft(x,y,9,7,palettes[0],true);tuft(x+9,y+2,6,5,palettes[1],true);
    }
    trees.sort((a,b)=>a[1]-b[1]).forEach(t=>tree(...t));
  }
  function bridge(intact){
    r(229,166,56,18,'#16709077');
    for(let i=0;i<14;i++){
      if(!intact&&i>=4&&i<=9)continue;
      const x=214+6*i,y=155+(i%3===1?1:0);
      r(x,y,7,27,bark);r(x+1,y+1,5,24,'#ad6537');
      r(x+1,y+2,5,21,i%2?'#dd924a':'#edab5c');
      r(x+1,y+3,1,18,'#ffcd76');r(x+3,y+5,1,9,'#cb8043');
      for(const q of [3,20])r(x+3,y+q,1,2,timber);
    }
    for(const y of [156,180]){
      for(const [x,w] of (intact?[[215,82]]:[[215,20],[277,20]])){
        r(x,y-6,w,5,bark);r(x,y-5,w,3,'#af6231');r(x,y-5,w,1,'#ffbd60');
      }
      for(let x=216;x<300;x+=20)if(intact||x!==256)post(x,y,8);
    }
    if(!intact){
      r(249,159,14,14,ink);r(250,160,12,12,'#d84732');
      r(255,161,2,6,'#fff6cf');r(255,168,2,2,'#fff6cf');
    }
  }
  function crate(x,y){
    stamp(x-8,y-15,[
      '.##############.',
      '#hhhhhhhhhhhhhh#',
      '#hlbbbbbbbbbbll#',
      '#hl##llllll##ll#',
      '#hlhhbbbbbbhhll#',
      '#hlbhhbbbbhhbll#',
      '#hlbbhhbbhhbbll#',
      '#hlbbbhhhhbbbll#',
      '#hlbbbhhhhbbbll#',
      '#hlbbhhbbhhbbll#',
      '#hlbhhbbbbhhbll#',
      '#hlhhbbbbbbhhll#',
      '#hl##bbbbbb##ll#',
      '#hlllllllllllll#',
      '#bbbbbbbbbbbbbb#',
      '.##############.'
    ],{'#':ink,l:'#d57b2c',h:'#ffcf60',b:'#92412b'});
  }
  function logs(x,y){
    for(let [a,b] of [[-14,-7],[-4,-7],[-9,-14]]){
      a+=x;b+=y;
      for(let j=0;j<15;j++){
        r(a+j,b+Math.floor((14-j)*.34),10,9,bark);
        r(a+j,b+Math.floor((14-j)*.34)+1,8,6,'#9f562c');
        r(a+j,b+Math.floor((14-j)*.34)+1,6,2,'#e99b4b');
      }
      oval(a+4,b+8,5,5,bark);oval(a+4,b+8,4,4,'#ffd775');oval(a+4,b+8,2,2,'#b36032');r(a+3,b+7,2,2,'#f6b958');
    }
  }
  function building(x,y,blue){
    const roof=blue?['#213357','#2b5483','#3172af','#469ad6','#6cc7ec']:['#612a34','#983339','#be4430','#ec6534','#ff9a45'];
    const w=blue?26:33;
    oval(x,y-1,w+8,7,'#679540');oval(x,y-1,w+1,5,'#48613c');
    r(x-w,y-34,w*2,35,ink);
    r(x-w+2,y-32,w*2-4,30,'#a56942');
    r(x-w+2,y-27,w*2-4,23,blue?'#b2b4ad':'#eab76a');
    for(let i=-w+3;i<w-2;i+=7){
      if(blue){
        for(let j=0;j<5;j++){
          r(x+i+(j%2?2:0),y-25+j*4,6,3,j===0?'#778890':(j+i)%3?'#dfd8be':'#f6eace');
        }
      }else{
        r(x+i,y-23,6,18,'#ffd581');r(x+i,y-22,2,15,'#ffeaac');
      }
    }
    r(x-w+1,y-5,w*2-2,4,'#776055');
    for(let i=-w+3;i<w-2;i+=7)r(x+i,y-5,6,2,'#b8a68e');
    for(const dx of [-w+1,w-6,-11,7]){
      r(x+dx,y-30,5,28,bark);r(x+dx+1,y-28,3,24,'#9e5337');r(x+dx+1,y-24,1,16,'#e5954c');
    }
    r(x-9,y-20,18,21,ink);r(x-7,y-18,14,18,'#543138');
    for(let i=-6;i<=5;i+=4)r(x+i,y-17,3,16,'#814333');
    r(x-1,y-17,2,16,bark);r(x+3,y-9,2,2,'#ffca61');
    r(x-11,y-21,22,4,bark);r(x-10,y-20,20,2,'#d7904b');
    r(x-11,y-1,22,3,'#714333');r(x-10,y-1,20,1,'#dfac6a');
    r(x-12,y+2,24,3,'#824737');r(x-11,y+2,22,1,'#edbc7b');
    for(const side of [-1,1]){
      const a=x+side*(w-8)-(blue?3:6);
      r(a-1,y-20,blue?7:11,11,ink);r(a,y-19,blue?5:9,9,'#a95134');
      r(a,y-18,blue?4:8,7,'#ffba41');r(a,y-18,blue?4:8,3,'#ffef8d');
      if(!blue)r(a+3,y-19,2,9,timber);
      r(a-2,y-10,blue?9:13,3,timber);r(a-2,y-10,blue?9:13,1,'#ffd58a');
    }
    if(!blue){
      r(x+15,y-57,10,26,ink);r(x+16,y-56,8,20,'#ac5742');r(x+17,y-56,3,20,'#d47c57');
      r(x+13,y-58,14,6,ink);r(x+14,y-57,12,4,'#be8b63');r(x+14,y-57,12,2,'#f3bf87');
    }
    // Staggered shingles and a recessed eave
    for(let j=0;j<=6;j++){
      const a=w-6+j*2, b=y-53+4*j;
      r(x-a-1,b-1,2*a+2,7,ink);
      r(x-a,b,2*a,5,roof[1]);r(x-a,b,2*a,3,roof[3]);
      for(let i=-a+1;i<a-4;i+=6){
        r(x+i,b,5,3,roof[(j+i)%3===0?2:3]);
        r(x+i,b,5,1,roof[4]);r(x+i+5,b+1,1,3,roof[1]);
      }
      r(x-a,b,2,4,roof[4]);r(x+a-2,b,2,4,roof[2]);
    }
    r(x-w-6,y-25,2*w+12,3,ink);r(x-w-5,y-25,2*w+10,1,'#c58143');
    r(x-w+4,y-56,w*2-8,5,ink);r(x-w+5,y-55,w*2-10,3,roof[2]);r(x-w+6,y-55,w*2-12,1,roof[4]);
    for(let j=0;j<=12;j++){
      const a=Math.floor(j*1.23);
      r(x-a-2,y-42+j,2*a+5,4,ink);
      r(x-a,y-42+j,2*a+1,3,'#ffd18a');
      r(x-a-1,y-43+j,2,2,roof[4]);r(x+a,y-43+j,2,2,roof[4]);
    }
    r(x-7,y-35,15,12,ink);r(x-6,y-34,13,10,roof[1]);
    if(blue){
      r(x-3,y-32,7,5,'#ffe676');r(x-2,y-27,5,1,'#ffc640');r(x,y-32,1,5,'#fff0b0');
      r(x-1,y-73,3,18,ink);r(x,y-73,1,17,'#edbd5b');
      r(x-2,y-75,5,4,'#754c32');r(x-1,y-75,3,3,'#ffda58');
      for(let j=0;j<11;j++){
        const width=21-Math.min(j,10-j);
        r(x+2,y-71+j,width,2,'#133762');r(x+2,y-71+j,width-1,1,j<6?'#3ab5ff':'#137dde');
      }
      r(x+6,y-69,2,6,'#fff9d4');r(x+4,y-67,6,2,'#fff9d4');
    }else{
      r(x-4,y-33,9,8,'#ffcf66');r(x-3,y-32,7,6,'#b95a2e');
      for(let i=-3;i<4;i++){r(x+i,y-29+i,1,1,'#ffcf66');r(x+i,y-29-i,1,1,'#ffcf66');}
      crate(x-29,y+3); crate(x-41,y+1);
    }
  }
  function courier(x,y,frame,carry,wood){
    oval(x,y,11,4,'#3a303566');
    y-=frame===1?1:0;
    stamp(x-10,y-25,[
      '.......######.......',
      '.....##yyyyyy##.....',
      '....#ywwwwyyyyy#....',
      '...#ywwyyyyyyyo#....',
      '...#wyyyyyyyyooh#...',
      '...#yyyyyyyyoooh#...',
      '..##oooooooooohh##..',
      '.#oyyyyyyyyyyyyyyo#.',
      '.#oooooooooooooooh#.',
      '..###hh#######hh##..',
      '...#hhsfffffffs#....',
      '...#hff#ffff#ff#....',
      '....#sf#ffff#fs#....',
      '....#ssffffffss#....',
      '...######ss####.....',
      '..#oh#rrrrrrrr##....',
      '..#oh#bbrrrbbbbl#...',
      '..#oh#lbbrbbl#bb#...',
      '..###flbbbbbb#ff#...',
      '....#ffbbbbbb###....',
      '.....##tllllt#......',
      '......#######.......'
    ],{'#':'#222136',y:'#ffca2e',w:'#fff7a0',o:'#ee8e1d',h:'#753c2a',f:'#ffe1a0',s:'#e89a61',r:'#ee5034',b:'#2181a0',l:'#51cdd7',t:'#304478'});
    for(let i=0;i<2;i++){
      const a=x-5+i*6,b=y-5-(frame==i+1?2:0);
      r(a,b,5,6,ink);r(a+1,b,3,2,'#405079');r(a+1,b+3,3,1,'#97553b');
    }
    if(carry)crate(x+11,y);
    if(wood)logs(x-12,y-4);
  }
  function enemy(x,y){
    oval(x,y,10,3,'#4c384a66');
    stamp(x-10,y-18,[
      '...####...','..#pprr#..','.#prrrrd#.','#prrrrddd#','#r######d#','#r#y##y#d#',
      '.#d####d#.','#rdrrrrdr#','#d######d#','.#b#..#b#.'
    ],{'#':ink,p:'#ff9076',r:'#ee4838',d:'#9c2635',y:'#ffeb60',b:'#834964'},2);
  }
  function barrier(x,y){
    post(x-7,y);post(x+7,y);
    r(x-12,y-14,24,9,ink);r(x-11,y-13,22,7,'#fff3c6');
    for(let j=0;j<7;j++)for(let i=-11;i<11;i++)if((i+14+j)%8<4)r(x+i,y-13+j,1,1,'#ef452d');
  }
  function icon(type,el){
    c=el.getContext('2d');
    switch(type){
      case 'enemy':enemy(16,23);break;
      case 'block':barrier(16,21);break;
      case 'cargo':crate(16,22);break;
      case 'bridge':
        r(1,22,30,2,'#4fc9ef');r(5,24,22,2,'#258bb7');
        for(const x of [2,19]){
          r(x,12,11,7,bark);r(x,13,11,4,'#df8645');r(x,13,11,1,'#ffe088');
          post(x+5,21,13);
        }
        r(15,4,2,5,'#ffc548');r(12,7,2,3,'#ff932f');r(18,6,2,3,'#ff932f');break;
      case 'logo':
        const parcel=canvas(16,16);crate(8,15);
        c=el.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(parcel,12,1,28,28);
        r(1,8,12,3,'#fff7d9');r(4,14,9,3,'#ffd250');r(7,20,6,3,'#ee9d2f');break;
    }
  }
  function setup(el,lines){
    seed=2197;
    const landscape=canvas();
    ground(lines);
    building(88,136,false);building(424,105,true);
    logs(181,80);logs(187,76);logs(181,86);
    const sprite=canvas(60,36);
    const spriteCtx=c;
    const surface=el.getContext('2d');surface.imageSmoothingEnabled=false;
    const ripples=Array.from({length:46},()=>{
      const y=int(0,319), [l,b]=banks(y);
      return {x:int(l+9,b-16),y,offset:rand()*7};
    });
    const tiles=[];
    for(const line of lines)line.slice(1).forEach(([a,b],i)=>{
      let [x,y]=line[i];
      for(;;){
        if(!tiles.some(p=>p.x===x&&p.y===y))tiles.push({x,y});
        if(x===a&&y===b)break;
        x+=Math.sign(a-x);y+=Math.sign(b-y);
      }
    });
    function draw(g,t,{showPath,playing,tool,hover}){
      c=surface;
      c.drawImage(landscape,0,0);
      for(const {x,y,offset} of ripples){
        const a=Math.sin(t*2+offset);
        if(a<0)continue;
        r(x,y+Math.round(3*Math.cos(t+offset)),Math.ceil(6*a),1,'#b8f7f4');
      }
      bridge(g.bridge);
      if(showPath){
        c.beginPath();
        c.moveTo(px(g.pos.x),px(g.pos.y));
        for(const a of g.plan)if(a.path)for(const p of a.path){
          if(!g.bridge&&p.y===10&&p.x>=15&&p.x<=17)c.moveTo(px(p.x),px(p.y));
          else c.lineTo(px(p.x),px(p.y));
        }
        c.lineCap='round';c.lineJoin='round';c.setLineDash([5,6]);c.lineDashOffset=playing?-g.time*7:0;
        c.lineWidth=4;c.strokeStyle='#764526a6';c.stroke();
        c.lineWidth=2.3;c.strokeStyle='#fffde3';c.stroke();
        c.setLineDash([]);
      }
      if(tool){
        for(const {x,y} of tiles)if(g.valid(tool,x,y)){
          const hot=hover&&x===hover.x&&y===hover.y;
          r(px(x)-7,px(y)-7,15,15,hot?'#fff19bee':'#187e7daa');
          c.strokeStyle=hot?'#ffac12':'#d0fff1';c.lineWidth=1;
          c.strokeRect(px(x)-7.5,px(y)-7.5,15,15);
          r(px(x)-2,px(y),5,1,'#ffffff');r(px(x),px(y)-2,1,5,'#ffffff');
        }
      }
      if(g.cargo)crate(px(g.cargo.x),px(g.cargo.y)+4);
      if(g.block)barrier(px(g.block.x),px(g.block.y)+5);
      if(g.enemy)enemy(px(g.enemy.x),px(g.enemy.y)+5);
      const x=px(g.pos.x), y=px(g.pos.y)+4;
      c=spriteCtx;c.clearRect(0,0,60,36);
      courier(30,30,playing&&g.plan[0]?.kind==='move'? [0,1,0,2][Math.floor(g.time*8)%4]:0,g.carrying,g.wood);
      c=surface;c.drawImage(sprite,x-35,y-35,70,42);
      if(!g.delivered){
        if(g.plan[0]?.kind!=='move'&&g.progress>0){
          r(x-12,y-38,24,5,ink);r(x-11,y-37,Math.round(22*g.progress),3,'#ffde46');
        }else{
          const yy=y-43+Math.round(Math.sin(t*3)*1.7);
          for(let j=0;j<=7;j++)r(x-7+j,yy+j,15-2*j,4,ink);
          for(let j=0;j<=5;j++)r(x-5+j,yy+j+2,11-2*j,1,j===0?'#fff8a0':'#ffcc23');
        }
      } else crate(x+14,y);
    }
    return {draw,tiles};
  }
  globalThis.Landscape={setup,icon};
})();
