'use strict';
// Pixel coordinates are shared by the canvas and controller hit test.
// live (app.js) exists only on the page; the tests load this file without it.
const liveLinks=()=>typeof live==='undefined'||!live.store?-1:live.store.order.length
function panelActions(s){
 const items=[]
 function add(action,label,x,y,w,active=false,h=91){items.push({action,label,x,y,w,h,active})}
 add('lab','Laboratoř',537,26,252,!s.game&&!s.live,82)
 add('game','Výzva',804,26,218,s.game,82)
 add('exit','Ukončit VR',1120,26,280,false,82)
 if(!s.game){
  const pinned=s.map&&s.probe,links=liveLinks(),switcher=s.live&&!pinned&&links>1
  add(s.map?'waves':'map',s.map?(pinned||switcher?'Vlny':'Zobrazit vlny'):(switcher?'Mapa':'Mapa signálu'),40,490,pinned||switcher?147:420,false,78)
  if(pinned)add('follow','K robotovi',203,490,257,false,78)
  else if(switcher)add('nextlink','Další zdroj',203,490,257,false,78)
  ;['Dřevo','Cihla','Beton'].forEach((m,i)=>add('mat'+i,m,510+303*i,144,285,s.mat===i))
  add('thinner','− 5 cm',510,255,255)
  add('thicker','+ 5 cm',1140,255,261)
  add('band0','2,4 GHz',510,366,427,s.band===0)
  add('band1','5 GHz',958,366,443,s.band===1)
  add('pause',s.paused?'Pokračovat':'Pozastavit',510,477,314,s.paused)
  add('speed',String(s.speed).replace('.',',')+'×',843,477,173)
  if(links>=0){add('reset','Obnovit',1035,477,170);add('live','Živě',1222,477,179,s.live)}
  else add('reset','Obnovit',1035,477,366)
 }else{
   if(!s.reveal)['A','B','C'].forEach((l,i)=>add('zone'+i,'Zóna '+l,510+303*i,302,285,s.zone===i,110))
   add(s.done?'game':s.reveal?'next':'guess',s.done?'Hrát znovu':s.reveal?(s.round===5?'Výsledek':'Další kolo'):'Potvrdit zónu '+'ABC'[s.zone],510,441,891,true,122)
 }
 return items
}
function findButton(buttons,uv){
 if(!uv)return null
 const [x,y]=[1440*uv[0],600*uv[1]]
 return buttons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.action||null
}
function paintPanel(c,s,hover){
 const ink='#10213c',blue='#2559f1'
 function text(label,x,y,size,color=ink,align='left',max=1440){
   c.fillStyle=color;c.font='bold '+size+'px DM, sans-serif';c.textAlign=align;c.textBaseline='middle'
   c.fillText(label,x,y,max)
 }
 c.clearRect(0,0,1440,600)
 c.fillStyle='#f9fbff';c.beginPath();c.roundRect(0,0,1440,600,45);c.fill()
 text('Ozvěna XR',49,69,55,ink)
 const measured=s.live&&!s.probe&&!s.game
 text(measured?'ŽIVÁ DATA PŘES JOIN':s.map&&!s.game?'SIMULACE WI-FI  ·  MAPA':'SIMULACE WI-FI',47,151,27,blue)
 if(measured){
   const d=liveDetails()
   text(d.source,45,202,35,ink,'left',410)
   text(d.reading?Lab.signal(s)+' %':'—',43,267,76,blue)
   text(d.reading||'',45,331,31,ink,'left',410)
   text(d.status,45,375,27,d.stale?'#94530a':ink,'left',410)
 }else{
   text(s.game?'Odezva zóny '+'ABC'[s.zone]:s.probe?'Signál u sondy':'Signál u robota',45,216,40,ink,'left',450)
   text(Lab.signal(s)+' %',40,307,111,blue)
 }
 c.save();c.translate(45,measured?406:369);graph(c,410,measured?55:s.map&&!s.game?51:89,s,'#f9fbff');c.restore()
 if(s.map&&!s.game&&!measured){
  const bar=c.createLinearGradient(128,0,354,0)
  Lab.colors.forEach((v,i)=>bar.addColorStop(i/(Lab.colors.length-1),v))
  c.fillStyle=bar;c.fillRect(128,443,226,17)
  text('0 %',45,452,28);text('100 %',458,452,28,ink,'right')
 }else if(s.game)text('Namiř a stiskni spoušť',45,539,31,'#4e6483')
 if(!s.game)text(s.cm?s.cm+' cm':'Bez zdi',950,301,43,ink,'center')
 else{
  text(s.done?'Výsledek':'Kolo '+s.round+' / 5',518,181,42)
  text('Body: '+s.score,1380,181,42,blue,'right')
  text(s.done?'Nalezeno '+s.score+' z 5 robotů':s.reveal?(s.zone===s.target?'Správně! ':'Vedle. ')+'Robot je v zóně '+'ABC'[s.target]+'.':'Najdi zónu s nejsilnější odezvou.',518,s.reveal?308:247,39,ink,'left',870)
 }
 for(const b of panelActions(s)){
   c.fillStyle=b.active?blue:'#e5edfc'
   c.beginPath();c.roundRect(b.x,b.y,b.w,b.h,21);c.fill()
   if(hover.includes(b.action)){c.strokeStyle='#ff752b';c.lineWidth=8;c.stroke()}
   text(b.label,b.x+b.w/2,b.y+b.h/2+2,37,b.active?'#fff':ink,'center',b.w-26)
 }
}
// Session lifecycle
const VR={depth:2.1,cy:.33,w:2.04,h:.85}
function makeRig(g){
 const T=THREE,anchor=new T.Group(),environment=new T.Group()
 const camera=new T.PerspectiveCamera(65,1,.04,45)
 const display=document.createElement('canvas');display.width=1440;display.height=600
 const c=display.getContext('2d')
 const tex=new T.CanvasTexture(display);tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=false;tex.minFilter=T.LinearFilter
 const plane=new T.Mesh(new T.PlaneGeometry(VR.w,VR.h),new T.MeshBasicMaterial({map:tex,transparent:true}))
 plane.position.set(0,VR.cy,-VR.depth)
 const floor=new T.GridHelper(34,68,0x44638b,0x29415e)
 floor.position.y=-1.52
 const base=new T.Mesh(new T.CylinderGeometry(.64,.81,.82,48),new T.MeshStandardMaterial({color:0x355070}))
 base.position.set(0,-1.11,-1.51)
 const edge=new T.Mesh(new T.TorusGeometry(.65,.009,8,64),new T.MeshBasicMaterial({color:0x5ca7ff}))
 edge.rotation.x=Math.PI/2;edge.position.set(0,-.8,-1.51)
 const rays=[0,1].map(()=>{
   const line=new T.Mesh(new T.CylinderGeometry(.0018,.0018,1,6),new T.MeshBasicMaterial({color:0x699ffc,transparent:true,opacity:.73}))
   const dot=new T.Mesh(new T.SphereGeometry(.012,12,10),new T.MeshBasicMaterial({color:0xff7629,depthTest:false}))
   dot.renderOrder=10
   anchor.add(line,dot);return {line,dot}
 })
 environment.add(plane,floor,base,edge)
 anchor.add(environment,g.root)
 g.scene.add(anchor)
 g.root.position.set(0,-.64,-1.51);g.root.rotation.y=.54;g.root.scale.setScalar(.174)
 g.under.visible=false
 g.scene.background=new T.Color(0x10213c);g.scene.fog=new T.Fog(0x10213c,4,16)
 let center=true,paintTime=-1,previous='',dirty=true,space=null
 const m=new T.Matrix4(),local=new T.Matrix4(),up=new T.Vector3(0,1,0)
 const origin=new T.Vector3(),dir=new T.Vector3(),end=new T.Vector3()
 const table=new T.Ray(),inverse=new T.Matrix4(),point=new T.Vector3()
 function aim(frame,src,ray){
   if(!space||!src)return null
   const pose=frame.getPose(src.targetRaySpace,space)
   if(!pose)return null
   local.copy(anchor.matrixWorld).invert().multiply(m.fromArray(pose.transform.matrix))
   origin.setFromMatrixPosition(local);dir.set(0,0,-1).transformDirection(local)
   const hit=Lab.hit(origin.toArray(),dir.toArray(),VR.depth,VR.cy,VR.w,VR.h)
   let sample=null
   if(state.map&&!state.game&&!hit){
     table.set(origin,dir).applyMatrix4(inverse.copy(g.root.matrix).invert())
     sample=Lab.floorHit(table.origin.toArray(),table.direction.toArray())
   }
   if(ray){
    const len=hit?(-VR.depth-origin.z)/dir.z:sample?point.set(sample[0],0,sample[1]).applyMatrix4(g.root.matrix).distanceTo(origin):1.75
    end.copy(origin).addScaledVector(dir,len)
    ray.line.visible=true;ray.line.position.lerpVectors(origin,end,.5);ray.line.scale.y=len
    ray.line.quaternion.setFromUnitVectors(up,dir)
    ray.dot.visible=!!(hit||sample);ray.dot.position.copy(end).addScaledVector(dir,-.012)
   }
   return sample?{probe:sample}:findButton(panelActions(state),hit)
 }
 function select(e){
   const key=aim(e.frame,e.inputSource)
   if(key==='exit'){e.frame.session.end();return}
   if(key){act(key);dirty=true}
 }
 function recenter(){center=true}
 function frame(now,f){
   if(!f||!xrSession)return
   space=g.renderer.xr.getReferenceSpace()
   if(!space)return
   if(center){
    const pose=f.getViewerPose(space)
    if(!pose)return
    m.fromArray(pose.transform.matrix);anchor.position.setFromMatrixPosition(m)
    dir.set(0,0,-1).transformDirection(m)
    anchor.rotation.y=Math.atan2(-dir.x,-dir.z);anchor.updateMatrixWorld(true);center=false
   }
   advance(now)
   const hits=[]
   for(let i=0;i<2;i++){
    const r=rays[i];r.line.visible=r.dot.visible=false
    const a=aim(f,xrSession.inputSources[i],r)
    if(typeof a==='string')hits.push(a)
   }
   const next=hits.join(',')
   if(dirty||next!==previous||now-paintTime>100){
     paintPanel(c,state,hits);tex.needsUpdate=true
     previous=next;paintTime=now;dirty=false
   }
   g.update(state);g.renderer.render(g.scene,camera)
 }
 function cleanup(){
   g.scene.add(g.root);g.root.position.set(0,0,0);g.root.rotation.y=0;g.root.scale.setScalar(1)
   g.under.visible=true;g.scene.remove(anchor);g.scene.background=null;g.scene.fog=null
   anchor.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});tex.dispose()
 }
 return {select,recenter,frame,cleanup}
}
const enter=$('#vr')
enter.onclick=async()=>{
 if(xrSession||enter.disabled)return
 if(!navigator.xr||!window.isSecureContext||!graphics.renderer){
   info('Spuštění na PICO 4 Ultra','<p>Otevři odkaz na laboratoř přímo v <b>PICO Browseru</b> v brýlích. Použij zabezpečenou adresu HTTPS, stiskni <b>Spustit VR</b> a povol vstup do virtuální reality.</p><p>Tento prohlížeč teď nemá k dispozici WebXR nebo WebGL. Na obrazovce můžeš dál používat oba režimy.</p>')
   return
 }
 const renderer=graphics.renderer
 let session=null,rig=null,closed=false
 function end(){
   if(closed)return
   closed=true
   if(rig){
    session.removeEventListener('select',rig.select);session.removeEventListener('squeeze',rig.recenter)
    renderer.setAnimationLoop(null);rig.cleanup()
   }
   renderer.xr.enabled=false;xrSession=null;enter.disabled=false
   cancelAnimationFrame(frameId);resize();sync();frameId=requestAnimationFrame(animate)
 }
 try{
   enter.disabled=true
   session=await navigator.xr.requestSession('immersive-vr')
   xrSession=session;cancelAnimationFrame(frameId)
   renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local')
   renderer.xr.setFramebufferScaleFactor(.95)
   await renderer.xr.setSession(session)
   session.addEventListener('end',end,{once:true})
   rig=makeRig(graphics)
   session.addEventListener('select',rig.select)
   session.addEventListener('squeeze',rig.recenter)
   renderer.setAnimationLoop(rig.frame)
 }catch(err){
   if(session)await session.end().catch(()=>{})
   end()
   info('VR se nespustilo',err.name==='NotAllowedError'?'<p>Vstup do VR nebyl povolen. Zkontroluj oprávnění v prohlížeči a zkus to znovu.</p>':'<p>Spusť stránku přímo v PICO Browseru a ukonči případnou předchozí VR relaci. Laboratoř zůstává dostupná na obrazovce.</p>')
 }
}
