export function tour({THREE,scene,renderer,zones,sun,W,FT,camera}){
  const rooms={
    'Prep':['floor1',19.8,-.23,37.4,14.3,-.5,.34,1.03],
    'Dining':['floor1',39.62,-.23,50.24,14,-.41,.38,1.02],
    'Kitchen':['floor1',19.8,-.23,50.2,14.5,-.61,.35,1.03],
    'Bedroom':['floor2',30.35,10.8,46.24,21.71,-.43,.55,.98],
    'Nursery':['floor2',30.35,-.24,46.24,10.6,-.40,.49,1.04],
    'Bath':['floor2',17.76,-.23,27.23,7.63,-.4,.45,1.06],
    'Playroom':['floor1',-.24,-.24,19.18,19.65,.35,.39,1.05],
    'Living':['floor1',31.81,15.15,50.24,40.4,3.91,.4,1.42],
    'Sofa':['floor1',35.75,21.58,46.25,26.79,.44,.32,.44],
    'Studio':['floor1',-.23,19.77,30.96,37.41,.25,.54,1.08],
    'Primary':['floor2',-.23,-.23,17.61,21.26,.45,.58,1.08],
    'Garden':['backyard',-2,-2,72,45.24,3.4,.66,1.6],
    'Front':['circle',32,-24,85,12,.355,.22,4.85]
  };
  scene.traverse(o=>{if(o.isSprite||o.userData.ghost)o.visible=false});
  const canvas=renderer.domElement,nav=document.createElement('nav');
  document.body.replaceChildren(canvas,nav);
  canvas.style.cssText='display:block;width:100vw;height:100vh;touch-action:none;cursor:grab';
  nav.style.cssText='position:fixed;inset:16px 8px auto;display:flex;flex-wrap:wrap;justify-content:center;gap:5px;pointer-events:auto';
  scene.background=new THREE.Color(0xf1dfc8);
  const view=new THREE.OrthographicCamera(-5,5,5,-5,.1,120);
  let angle,tilt,zoom,center,width,depth;
  function draw(){
    const aspect=innerWidth/innerHeight;
    const span=zoom*Math.max((width*Math.abs(Math.cos(angle))+depth*Math.abs(Math.sin(angle)))*1.09/aspect,((width*Math.abs(Math.sin(angle))+depth*Math.abs(Math.cos(angle)))*Math.sin(tilt)+center.y*2.6)*1.31);
    view.top=span/2;view.bottom=-view.top;view.right=view.top*aspect;view.left=-view.right;view.updateProjectionMatrix();
    view.position.set(Math.sin(angle)*Math.cos(tilt),Math.sin(tilt),Math.cos(angle)*Math.cos(tilt)).multiplyScalar(45).add(center);
    view.lookAt(center);renderer.render(scene,view);
  }
  function select(name){
    const [zone,x,y,X,Y,a,t,h]=rooms[name];
    for(const z of Object.values(zones)){z.group.visible=z.id===zone;z.portals.forEach(p=>p.obj.visible=false)}
    if(!zones.floor1.tourVisibility)zones.floor1.tourVisibility=zones.floor1.group.children.map(o=>[o,o.visible]);
    for(const [obj,visible] of zones.floor1.tourVisibility){
      obj.visible=name==='Sofa'?obj.name==='Linen sofa'||(obj.geometry?.type==='PlaneGeometry' && obj.position.y>.001 && obj.position.y<.02):visible;
    }
    for(const w of zones[zone].walls){
      w.mesh.visible=name!=="Sofa" && !(name==="Studio" && w.a.z===38*FT) && !(name==="Primary" && w.a.z===22*FT) && !(name==="Dining" && w.header) && !(name==='Bedroom' && w.a.z===22*FT && w.b.z===22*FT);
    }
    const child=zones.floor1.group.children.find(o=>o.userData.previewAdrian);
    if(child) child.visible=name==='Prep'||name==='Kitchen';
    angle=a;tilt=t;zoom=1;center=W((x+X)/2,(y+Y)/2,h);width=(X-x)*FT;depth=(Y-y)*FT;
    renderer.clippingPlanes=[[1,0,-x],[-1,0,X],[0,1,-y],[0,-1,Y]].map(([i,j,k])=>new THREE.Plane(new THREE.Vector3(i,0,j),k*FT));
    scene.background.set(name==='Front'?0xd7d5db:0xf1dfc8);
    if(name==='Front'){
      for(const obj of zones.circle.group.children)obj.visible=obj.name==='Dark roof cottage';
      renderer.clippingPlanes=[];
      zoom=.97;
    }
    sun.target.position.copy(center);sun.position.copy(center).add(new THREE.Vector3(4,12,6));sun.color.set(0xffebce);
    for(const b of nav.children){const active=b.textContent===name;b.style.background=active?'#314a42':'#fffaf2';b.style.color=active?'white':'#314a42'}
    draw();
  }
  for(const name of Object.keys(rooms)){
    const b=document.createElement('button');b.textContent=name;b.style.cssText='font:600 13px system-ui;border:0;border-radius:20px;padding:9px 9px;cursor:pointer;box-shadow:0 2px 6px #65462618';b.onclick=()=>select(name);nav.append(b);
  }
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{if(e.buttons){angle+=e.movementX*.006;tilt=Math.max(.09,Math.min(1.5,tilt+e.movementY*.006));draw()}};
  canvas.onwheel=e=>{zoom=Math.max(.35,Math.min(1.8,zoom+e.deltaY*.001));draw()};
  addEventListener('resize',draw);select(Object.keys(rooms).find(n=>n.toLowerCase()===location.hash.slice(1))||'Kitchen');
}
