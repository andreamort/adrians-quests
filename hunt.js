// Coordinates are in the original 1586 × 992 illustrations. Hide points mark the lower edge.
const scenes=[
 ['toys','Toy Workshop',[[889,592,'the train'],[674,140,'the balcony'],[248,637,'the bridge'],[1049,433,'the treasure chest']],[[1295,245,'Reading owl'],[1420,893,'Frog'],[414,132,'Rocket'],[428,917,'Duck'],[1074,898,'Xylophone']]],
 ['beach','Beach Carnival',[[637,573,'the sandcastle'],[510,838,'the blue basket'],[855,200,'the candy stand'],[1483,466,'the sailboat']],[[425,762,'Crab'],[1466,285,'Fishing penguin'],[176,219,'Panda'],[1039,464,'Turtle'],[1332,509,'Dolphin']]],
 ['market','Autumn Fair',[[740,622,'the apple cart'],[338,438,'the bakery roof'],[1450,648,'the pumpkin wagon'],[395,879,'the garden fence']],[[920,68,'Pinwheel'],[1107,363,'Kite'],[1303,605,'Pumpkin face'],[1329,847,'Frog'],[119,358,'Koala']]]
];
const previous=[];
export function hunt(root,{exit,finish,sound=()=>{},star=()=>{}}){
 const box=document.createElement('div');
 root.append(box);
 box.innerHTML=`<style>
 .eh{position:absolute;inset:0;display:grid;grid-template-rows:auto 1fr auto;background:#20224d;color:white;font:bold clamp(14px,2vw,20px) ui-rounded,'Arial Rounded MT Bold',system-ui;overflow:hidden;user-select:none;z-index:9}
 .eh *{box-sizing:border-box}
 .eh header,.eh footer,.eh nav{display:flex;justify-content:center;align-items:center;gap:clamp(5px,1vw,16px)}
 .eh header,.eh footer{padding:8px max(8px,env(safe-area-inset-left));background:#292957}
 .eh header strong{flex:1}.eh small{display:block;font-size:.72em;color:#9ceadc;letter-spacing:.04em}
 .eh button{font:inherit;color:#24214d;background:#fff8ef;border:0;border-radius:18px;min-height:42px;min-width:42px;padding:6px 12px;cursor:pointer;box-shadow:0 3px #13153b}
 .eh button:active{transform:translateY(2px)}.eh button[hidden]{display:none}
 .eh .go{background:#7df4cd}.eh .hint{background:#ffdc71}
 .eh main{position:relative;overflow:hidden;touch-action:none;cursor:zoom-in;background:radial-gradient(#7878ac,#282956);min-height:0}
 .eh article{position:absolute;width:1586px;height:992px;transform-origin:0 0;background-size:cover}
 .eh .kid{position:absolute;overflow:hidden;transform:translate(-50%,-100%);clip-path:polygon(0 0,100% 0,100% 93%,66% 98%,35% 100%,0 95%);filter:drop-shadow(1px 2px 2px #54251869)}
 .eh .kid img{width:100%;display:block}
 .eh .ring{position:absolute;border:7px solid #fff;box-shadow:0 0 0 5px #10c79a,0 2px 10px #0008;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}
 .eh .look{box-shadow:0 0 0 2500px #16153c88;border-color:#ffdf68}
 .eh .pic{display:block;width:clamp(40px,7vh,72px);aspect-ratio:1;border:3px solid white;border-radius:50%;background-color:#cbf1ff;position:relative}
 .eh .done:after{content:'✓';position:absolute;inset:0;background:#007f65bb;border-radius:50%;display:grid;place-items:center;font-size:28px;color:white}
 .eh output{flex:1;max-width:390px;text-align:center;font-size:.9em}
 .eh .score{color:#ffdc71;white-space:nowrap}
 @media(max-width:580px){.eh footer{flex-wrap:wrap}.eh output{flex-basis:100%;order:-1}.eh button{padding:5px 8px}.eh header strong{font-size:13px}.eh nav{gap:3px}.eh .score{font-size:12px}}
 @media(max-height:500px){.eh header,.eh footer{padding:3px 8px}.eh .pic{width:38px}}
 </style><header><button aria-label="Leave hunt">‹</button><strong></strong><span class="score"></span><nav><button aria-label="Zoom out">−</button><button aria-label="Fit scene">Fit</button><button aria-label="Zoom in">+</button></nav></header>
 <main><article></article></main><footer><nav></nav><output aria-live="polite"></output><button class="hint">Hint</button><button class="go" hidden></button></footer>`;
 box.className='eh';
 const q=x=>box.querySelector(x),view=q('main'),map=q('article'),msg=q('output'),tray=q('footer nav'),next=q('.go'),hint=q('.hint');
 let round=0,points=0,targets,z,base,x,y,clue=0,finished=false;
 const W=1586,H=992,clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
 function draw(){
  const bound=(v,n)=>n>=0?n/2:clamp(v,n,0);
  x=bound(x,view.clientWidth-W*z);y=bound(y,view.clientHeight-H*z);
  map.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';
  view.style.cursor=z>base?'grab':'zoom-in';
 }
 function fit(){base=Math.min(view.clientWidth/W,view.clientHeight/H);z=base;x=y=0;draw()}
 function zoom(scale,a=view.clientWidth/2,b=view.clientHeight/2){
  const n=clamp(scale,base,Math.max(1.6,base*4));x=a-(a-x)*n/z;y=b-(b-y)*n/z;z=n;draw()
 }
 const ro=new ResizeObserver(fit);ro.observe(view);
 const clean=()=>{ro.disconnect();box.remove()};
 q('header button').onclick=()=>{clean();exit()};
 const [minus,reset,plus]=box.querySelectorAll('header nav button');
 minus.onclick=()=>zoom(z/1.6);reset.onclick=fit;plus.onclick=()=>zoom(z*1.6);
 function start(){
  const [id,title,spots,extras]=scenes[round],url='url(art/hunt/'+id+'.jpg)';
  const choices=spots.filter(p=>p!==previous[round]),p=previous[round]=choices[Math.floor(Math.random()*choices.length)];
  const w=118-round*13;
  q('strong').innerHTML='<small>FIND ETHAN · '+(round+1)+'/3</small>'+title;
  q('.score').textContent='★ '+points;
  map.replaceChildren();map.style.backgroundImage=url;
  map.innerHTML='<div class="kid" style="left:'+p[0]+'px;top:'+p[1]+'px;width:'+w+'px;height:'+w*.56+'px"><img draggable="false" src="art/spr/p_ethan.webp"></div>';
  const pool=extras.slice(),pick=()=>pool.splice(Math.floor(Math.random()*pool.length),1)[0];
  targets=[[p[0],p[1]-w*.28,'Ethan'],pick(),pick()].map(([a,b,name],i)=>{
   const icon=document.createElement('span');icon.className='pic';icon.title=name;icon.setAttribute('role','img');icon.setAttribute('aria-label',name);
   icon.style.background=i?url+' '+(a-65)/(W-130)*100+'% '+(b-65)/(H-130)*100+'% / '+W/130*100+'% auto':'#cef4ff url(art/spr/p_ethan.webp) center top / 120% auto no-repeat';
   return {a,b,name,icon}
  });
  tray.replaceChildren(...targets.map(t=>t.icon));clue=0;next.hidden=true;hint.hidden=false;
  msg.textContent='Find Ethan! Two bonus pictures to spot.';
  fit();sound('start');
 }
 function ring(t,size,look=false){
  const el=document.createElement('div');el.className='ring'+(look?' look':'');
  el.style.cssText='left:'+t.a+'px;top:'+t.b+'px;width:'+size+'px;height:'+size+'px';map.append(el)
 }
 hint.onclick=()=>{
  const t=targets.find(t=>!t.done);if(!t)return;
  msg.textContent=t===targets[0]?'Look near '+previous[round][2]+'!':'Look for '+t.name.toLowerCase()+'!';
  if(clue++||t!==targets[0]){q('.look')?.remove();fit();zoom(Math.max(base,Math.min(view.clientWidth,view.clientHeight)/560),x+t.a*z,y+t.b*z);x=view.clientWidth/2-t.a*z;y=view.clientHeight/2-t.b*z;draw();ring(t,310,true)}
 };
 function tap(a,b){
  const dist=t=>Math.hypot((a-x)/z-t.a,(b-y)/z-t.b);
  const t=targets.filter(t=>!t.done).sort((u,v)=>dist(u)-dist(v))[0];
  if(!t)return;
  if(dist(t)>Math.max(63,22/z)){if(z===base)zoom(z*2,a,b);else msg.textContent='Keep looking! Drag to explore.';return}
  t.done=true;t.icon.classList.add('done');q('.look')?.remove();clue=0;ring(t,128);
  q('.score').textContent='★ '+(++points);sound(t===targets[0]?'baby':'bonus');
  msg.textContent=t.name+' found!';
  if(t===targets[0]){star(round+1);next.hidden=false;next.textContent=round===2?'Finish ✓':'Next →';msg.textContent='Peekaboo! Find bonuses or move on.'}
  if(targets.every(u=>u.done)){hint.hidden=true;msg.textContent='All three found!'}
 }
 next.onclick=()=>{if(finished||!targets[0].done)return;if(++round<3)start();else{finished=true;clean();finish(points)}};
 const fingers=new Map();let moved=false,origin;
 function pos(e){const r=view.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
 const gap=()=>{const [a,b]=fingers.values();return Math.hypot(a[0]-b[0],a[1]-b[1])};
 view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);origin=pos(e);fingers.set(e.pointerId,origin);moved=fingers.size>1};
 view.onpointermove=e=>{
  const old=fingers.get(e.pointerId);if(!old)return;
  const p=pos(e),d=fingers.size===2?gap():0;fingers.set(e.pointerId,p);
  if(d)zoom(z*gap()/d,(p[0]+old[0])/2,(p[1]+old[1])/2);
  else if(moved||Math.hypot(p[0]-origin[0],p[1]-origin[1])>6){moved=true;x+=p[0]-old[0];y+=p[1]-old[1];draw()}
 };
 view.onpointerup=e=>{if(fingers.delete(e.pointerId)&&!moved)tap(...pos(e))};
 view.onpointercancel=e=>fingers.delete(e.pointerId);
 view.onwheel=e=>{e.preventDefault();zoom(z*Math.exp(-e.deltaY*.002),...pos(e))};
 start();return clean
}
