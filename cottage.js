import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Metres. The front of the cottage faces +Z. Keep the entrance on the street's existing axis.
export function cottage(winter=false){
  const home=new T.Group(), batches=new Map(), repeated=new Map();
  home.name='Dark roof cottage';home.userData.door=new T.Vector3(4.6,0,2.15);
  const cream=0xf3f1f0,trim=0xfffaf6,black=0x211e27,glass=0x9da2b7,
        edge=0x615d6b,slate=0x494553,stone=0xd1bdb2;
  const V=(...p)=>new T.Vector3(...p);
  let seed=129;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function material(color){return new T.MeshStandardMaterial({color,roughness:color===glass?.29:.76,metalness:color===glass?.17:0})}
  function add(c,g,x=0,y=0,z=0,rz=0,ry=0){
    if(g.index)g=g.toNonIndexed();
    g.clearGroups();g.rotateZ(rz);g.rotateY(ry);g.translate(x,y,z);
    if(!batches.has(c))batches.set(c,[]);
    batches.get(c).push(g);
  }
  function box(c,x,y,z,w,h,d,r=.035,rz=0,ry=0){
    add(c,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z,rz,ry);
  }
  function pipe(c,pts,r){
    const path=new T.CatmullRomCurve3(pts.map(p=>V(...p)));
    add(c,new T.TubeGeometry(path,Math.max(4,pts.length*3),r,9,false));
  }
  function stamp(key,geometry,color,x,y,z,sx,sy,sz,rz=0,ry=0){
    if(!repeated.has(key))repeated.set(key,{g:geometry(),items:[]});
    repeated.get(key).items.push([new T.Matrix4().compose(V(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(0,ry,rz,'YXZ')),V(sx,sy,sz)),new T.Color(color)]);
  }
  const oval=(c,x,y,z,w,h,d,a=0)=>stamp('leaves',()=>new T.SphereGeometry(1,9,6),c,x,y,z,w,h,d,a);
  // Recessed joints between horizontal courses and tapered boards at the gables.
  function courses(x0,x1,front,back,height,n,topLeft=height,topRight=height){
    const dh=height/n;
    for(let i=0;i<n;i++)box(cream,(x0+x1)/2,(i+.5)*dh,(front+back)/2,x1-x0,dh-.006,front-back,.067);
    const rise=Math.max(topLeft,topRight)-height;
    if(!rise)return;
    const rows=Math.ceil(rise/dh);
    for(let i=0;i<rows;i++){
      const w=(x1-x0)*(1-(i+.36)/rows);
      box(cream,topLeft>topRight?x0+w/2:x1-w/2,height+(i+.5)*rise/rows,(front+back)/2,w,rise/rows-.005,front-back,.055);
    }
  }
  courses(-7,-3.27,-.37,-6.95,3.36,8,3.36,4.65);
  courses(2.35,6.65,-1.35,-7.03,4.54,11,7.39,4.54);
  courses(-3.36,2.46,0,-7.55,7.38,17);
  for(let i=0;i<6;i++)box(cream,-.45,7.38+(i+.5)*.413,-3.775,5.82*(1-(i+.31)/6),.41,7.55,.05);
  // Rounded slate tabs laid in overlapping rows. Reuse the same tile mesh for every pitch.
  function tab(){
    const s=new T.Shape();s.moveTo(-.58,-.43);s.lineTo(.23,-.43);s.quadraticCurveTo(.55,-.43,.55,0);s.quadraticCurveTo(.55,.43,.23,.43);s.lineTo(-.58,.43);s.closePath();
    const g=new T.ExtrudeGeometry(s,{depth:.062,bevelSegments:2,bevelThickness:.026,bevelSize:.045,curveSegments:4});
    g.rotateX(-Math.PI/2);return g;
  }
  function roof(x1,y1,x2,y2,back,front,rows,cols,turn=0){
    const len=Math.hypot(x2-x1,y2-y1),sign=Math.sign(x2-x1),a=Math.atan2((y2-y1)*sign,Math.abs(x2-x1));
    const depth=front-back,c=Math.cos(turn),s=Math.sin(turn);
    const xyz=(x,y,z)=>[x*c+z*s,y,z*c-x*s];
    box(edge,...xyz((x1+x2)/2,(y1+y2)/2,(front+back)/2),len,.32,depth,.094,a,turn);
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const t=(i+.5)/rows,z=back+(j+.5)*depth/cols;
      const p=xyz(x1+(x2-x1)*t,y1+(y2-y1)*t+.218,z);
      stamp('slates',tab,winter?0xecebf3:[0x484653,0x54505e,0x514d5a,0x4b4754][Math.floor(rand()*4)],...p,len/rows*1.03,1,depth/cols*1.026,a*sign+.087,turn+(sign<0?Math.PI:0));
    }
    pipe(black,[xyz(x2,y2-.04,back),xyz(x2,y2-.04,front)],.105);
  }
  roof(-.45,9.8,2.91,7.06,-7.92,.53,8,13);
  roof(-.45,9.8,-3.81,7.06,-7.92,.53,8,13);
  roof(-3.27,4.66,-7.44,3.21,-7.34,.01,8,12);
  roof(2.38,7.39,7.02,4.29,-7.41,-.92,10,10);
  for(let i=0;i<10;i++)box(edge,-.45,9.98,-7.51+i*.849,.65,.46,.87,.212);
  box(0xbab6be,-2.12,9.09,-3.91,1.02,2.51,.99,.075);
  box(edge,-2.12,10.37,-3.91,1.33,.39,1.29,.095);
  box(0x302d38,-2.12,10.572,-3.91,.69,.025,.64,.01);
  // Cold silvery glazing set into contrasting raised window casings.
  function windowGrid(x,y,z,w,h,vertical,horizontal,side=false,transom=false){
    function piece(c,u,v,depth,W,H,D,r){
      box(c,x+(side?depth:u),y+v,z+(side?-u:depth),W,H,D,r,0,side?Math.PI/2:0);
    }
    piece(trim,0,0,.044,w+.36,h+.36,.17,.074);
    piece(black,0,0,.139,w+.09,h+.09,.144,.068);
    if(transom){
      const sill=h*(horizontal[0]-.5);
      for(const u of [.28,.78])piece(black,(u-.5)*w,0,.263,.18,h,.07,.03);
      piece(black,0,sill,.263,w,.18,.07,.03);
      for(const [l,r] of [[0,.28],[.28,.55],[.55,.78],[.78,1]])
        piece(glass,(l+r-1)*w/2,(horizontal[0]-1)*h/2,.205,(r-l)*w-.105,h*horizontal[0]-.12,.086,.042);
    }
    const xs=[0,...vertical,1],ys=[0,...horizontal,1];
    for(let i=1;i<xs.length;i++)for(let j=transom?2:1;j<ys.length;j++){
      const u=(xs[i]+xs[i-1]-1)*w/2,v=(ys[j]+ys[j-1]-1)*h/2;
      piece(glass,u,v,.205,(xs[i]-xs[i-1])*w-.083,(ys[j]-ys[j-1])*h-.091,.086,.042);
    }
    const offset=transom?h*horizontal[0]:0;
    for(const u of vertical)piece(black,(u-.5)*w,offset/2,.25,.068,h-offset,.053,.022);
    for(const v of horizontal)piece(black,0,(v-.5)*h,.25,w,.072,.057,.023);
  }
  windowGrid(-.45,2.02,0,3.88,2.98,[.4,.735],[]);
  windowGrid(-.45,5.57,0,3.88,3.23,[.145,.28,.45,.62,.78,.895],[.225,.48,.74],false,true);
  for(const x of [-5.87,-4.46])windowGrid(x,1.91,-.37,.86,2.77,[.5],[.33,.68]);
  windowGrid(3.34,4.49,-1.35,.83,1.47,[.5],[.5]);
  windowGrid(6.65,2.17,-3.78,1.25,2.28,[.5],[.4],true);
  // Recessed fanlight entrance and a single round porch column.
  box(stone,4.56,.145,.09,4.04,.29,2.87,.09);
  box(stone,4.6,.078,1.72,2.18,.156,.63,.06);
  box(black,4.6,1.31,-1.24,1.91,2.12,.22,.075);
  for(const side of [-1,1]){
    box(trim,4.6+side*1.02,1.31,-1.235,.16,2.13,.21,.05);
    box(0x312c34,4.6+side*.455,1.29,-1.10,.84,1.91,.095,.042);
    box(black,4.6+side*.455,1.29,-1.039,.65,1.63,.063,.03);
    oval(0x514746,4.6+side*.115,1.21,-.975,.066,.066,.058);
  }
  const arc=(r,z)=>Array.from({length:17},(_,i)=>[4.6+r*Math.cos(i*Math.PI/16),2.32+r*Math.sin(i*Math.PI/16),z]);
  const fan=new T.Shape();fan.absarc(0,0,.93,0,Math.PI,false);fan.closePath();
  add(glass,new T.ShapeGeometry(fan,28),4.6,2.32,-1.15);
  pipe(trim,arc(1.02,-1.22),.086);pipe(black,arc(.926,-1.11),.087);
  for(const i of [4,8,12])pipe(black,[[4.6,2.32,-1.08],arc(.91,-1.08)[i]],.045);
  box(black,4.6,2.32,-1.08,1.88,.12,.12);
  add(trim,new T.CylinderGeometry(.214,.23,2.86,28),5.94,1.72,1.12);
  for(const y of [.39,3.06])box(trim,5.94,y,1.12,.65,.2,.65,.065);
  roof(-1.41,3.8,1.57,3.19,-6.78,-2.41,5,8,-Math.PI/2);
  for(const x of [3.23,6.33]){
    pipe(black,[[x,3.22,.29],[x,2.7,.29]],.019);
    add(black,new T.CylinderGeometry(.045,.236,.16,8),x,2.68,.29);
    add(0xffe4ab,new T.CylinderGeometry(.165,.126,.33,8),x,2.44,.29);
    for(const dx of [-.126,.126])pipe(black,[[x+dx,2.61,.41],[x+dx*.78,2.28,.39]],.016);
    box(black,x,2.26,.29,.31,.057,.31,.023);
  }
  for(const [x,top,z,s] of [[-7.44,3.21,-.08,1],[7.02,4.29,-1.03,-1],[2.91,7.06,.37,-1],[-3.81,7.06,.37,1]]){
    const foot=x< -3.5&&top>6?4.67:.15;
    pipe(black,[[x,top,z],[x,top-.21,z],[x+s*.36,top-.42,z],[x+s*.39,top-.72,z],[x+s*.39,foot+.26,z],[x+s*.39,foot+.09,z+.17]],.084);
  }
  // Miniature garden plinth with a clear front step.
  box(winter?0xeaf1f9:0x86ae60,-.19,-.235,-2.69,15.68,.53,10.57,.245);
  box(0xe1cfb7,-2.48,.088,.77,9.36,.19,1.76,.092);
  box(0x73513e,-2.48,.185,.77,9.15,.046,1.57,.022);
  for(const x of [-6.35,-5.06,-3.82]){
    const h=x===-5.06?.76:1.12;
    oval(0x4f7d35,x,.23+h*.46,.66,.48,h*.52,.44);
    for(let i=0;i<65;i++){
      const t=i/65*2-1,a=i*2.4,r=.41*Math.sqrt(1-t*t);
      oval(winter&&t>.45?0xffffff:[0x628b3d,0x80a547,0x537933][i%3],x+r*Math.cos(a),.23+h*(.55+t*.48),.66+r*Math.sin(a),.115,.165,.11,.25*Math.cos(a));
    }
  }
  for(const x of [-2.26,-.65,1.04]){
    const scale=x===-.65?.73:1;
    for(let j=0;j<7;j++){
      const a=j*2.4;oval(0x759b4e,x+.4*Math.cos(a),.4,.86+.31*Math.sin(a),.32,.18,.21,a);
    }
    for(const [dx,h,z,r] of [[0,.94,.66,.36],[-.41,.63,1,.23],[.38,.61,1.16,.265]]){
      for(let i=0;i<18;i++){
        const a=i*2.4,t=i/9-1,f=r*.75*Math.sqrt(1-t*t);
        oval(i%2?0xfffcf6:0xebe8e0,x+scale*(dx+f*Math.cos(a)),.2+scale*(h-.2+t*r*.69),z+f*Math.sin(a),r*.48,r*.5,r*.48);
      }
    }
  }
  if(!winter)for(let i=0;i<560;i++){
    const x=i<350?rand()*14.96-7.68:(i%2?7.21:-7.63)+rand()*.22,z=i<350?1.87+rand()*.42:rand()*9.32-7.43;
    if(x>3.37&&x<5.84)continue;
    stamp('grass',()=>new T.ConeGeometry(1,1,6),[0x659444,0x8ebf5c,0x76994f][i%3],x,.104,z,.055,.17+rand()*.16,.058,rand()*.6-.3);
  }
  for(const [c,geos] of batches){
    const g=mergeGeometries(geos,false),m=new T.Mesh(g,material(c));home.add(m);
    for(const item of geos)item.dispose();
  }
  for(const {g,items} of repeated.values()){
    const m=new T.InstancedMesh(g,material(0xffffff),items.length);
    items.forEach(([matrix,color],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color)});home.add(m);
  }
  for(const o of home.children)o.receiveShadow=o.castShadow=true;
  return home;
}
