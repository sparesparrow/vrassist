'use strict';
// All distances inside the table model are drawing units. The XR rig scales the table to a comfortable size.
function createScene(canvas) {
 const T=THREE,V=T.Vector3,pi=Math.PI, tau=2*pi
 const opts={alpha:true,antialias:true,powerPreference:'high-performance'}
 const context=canvas&&(canvas.getContext('webgl2',opts)||canvas.getContext('webgl',opts))
 const renderer=context?new T.WebGLRenderer({canvas,context,...opts}):null
 renderer?.setClearColor(0,0)
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-5,5,4,-4,.1,80)
 const root=new T.Group();scene.add(root)
 const materials=new Map()
 function mat(c){
   if(typeof c==='object')return c
   if(!materials.has(c))materials.set(c,new T.MeshStandardMaterial({color:c,roughness:.65,metalness:.055}))
   return materials.get(c)
 }
 function add(parent,obj,x=0,y=0,z=0){obj.position.set(x,y,z);parent.add(obj);return obj}
 const group=(p,...v)=>add(p,new T.Group(),...v)
 const mesh=(p,g,c,...v)=>add(p,new T.Mesh(g,mat(c)),...v)
 const box=(p,c,x,y,z,w,h,d,r=0,n=2)=>mesh(p,r?new RoundedBoxGeometry(w,h,d,n,r):new T.BoxGeometry(w,h,d),c,x,y,z)
 const cyl=(p,c,x,y,z,r,h,r2=r,s=48)=>mesh(p,new T.CylinderGeometry(r,r2,h,s),c,x,y,z)
 const ring=(p,c,x,y,z,r,t)=>{const a=mesh(p,new T.TorusGeometry(r,t,8,72),c,x,y,z);a.rotation.x=pi/2;return a}
 const ball=(p,c,x,y,z,r)=>mesh(p,new T.SphereGeometry(r,20,14),c,x,y,z)
 const basic=(color,opacity=1)=>new T.MeshBasicMaterial({color,opacity,transparent:opacity<1,depthWrite:opacity>=1,side:T.DoubleSide})
 const sky=add(scene,new T.HemisphereLight(0xfffdff,0xa6bde7,1.77))
 const sun=add(scene,new T.DirectionalLight(0xfff5e8,2.1),-4,9,5)
 add(scene,new T.DirectionalLight(0xc9dfff,1.09),1,4,-6)
 const ink=0x203652, navy=0x122542,steel=0x7187a4,white=0xf9fcff, blue=0x205dff,orange=0xff7225, black=0x101d30
 const led=basic(0x5afaff),bright=basic(0x275dfb), amber=basic(0xff752b)
 function texture(w,h,paint){
   const el=document.createElement('canvas');el.width=w;el.height=h;paint(el.getContext('2d'),w,h)
   const tex=new T.CanvasTexture(el);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex
 }
 function decal(p,tex,x,y,z,w,h,opacity=1){
   const m=mesh(p,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:true,opacity,depthWrite:false}),x,y,z)
   m.rotation.x=-pi/2;return m
 }
 const shade=texture(128,128,c=>{
   const g=c.createRadialGradient(64,64,0,64,64,64)
   g.addColorStop(0,'#1c355aae');g.addColorStop(.58,'#263f6a50');g.addColorStop(1,'#31457a00')
   c.fillStyle=g;c.fillRect(0,0,128,128)
 })
 const shadow=(p,x,z,w,d,a,y=.018)=>decal(p,shade,x,y,z,w,d,a)
 const floor=group(root)
 const under=shadow(floor,.02,.08,12.6,7.8,.72,-.54)
 box(floor,0x899fbe,0,-.339,0,8.85,.19,4.83,.08)
 box(floor,0x425979,0,-.258,0,8.89,.08,4.87,.038)
 box(floor,0xd3dff1,0,-.13,0,9,.25,5,.11,4)
 const grid=texture(1800,1000,(c,w,h)=>{
   c.fillStyle='#f6f9ff';c.fillRect(0,0,w,h)
   c.strokeStyle='#c0d0e6';c.lineWidth=1.6
   for(let x=0;x<=w;x+=100){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}
   for(let y=0;y<=h;y+=100){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
   c.strokeStyle='#93aec7';c.lineWidth=2.2
   for(let x=100;x<w;x+=200)for(let y=100;y<h;y+=200){
    c.beginPath();c.moveTo(x-7,y);c.lineTo(x+7,y);c.moveTo(x,y-7);c.lineTo(x,y+7);c.stroke()
   }
   for(let i=0;i<81;i++)c.fillRect(100+20*i,954,2,i%5===0?22:9)
   c.lineWidth=4;c.strokeStyle='#879dbc';c.strokeRect(10,10,w-20,h-20)
 })
 const top=decal(floor,grid,0,0,0,8.82,4.83)
 top.material.transparent=false;top.material.depthWrite=true
 for(const x of [-4.18,4.18])for(const z of [-2.18,2.18]){
   cyl(floor,steel,x,.006,z,.063,.01)
   box(floor,ink,x,.014,z,.08,.008,.015).rotation.y=.8
   cyl(floor,navy,x,-.427,z,.19,.09)
 }
 for(const x of [-3.6,3.6]){
  for(let n=0;n<6;n++)box(floor,ink,x+(n-2.5)*.11,-.13,2.5,.053,.1,.012,.006).rotation.z=-.42
 }
 box(floor,navy,0,-.13,2.5,1.46,.11,.015,.006)
 for(let i=-1;i<=1;i++)box(floor,i?bright:led,i*.42,-.13,2.514,.36,.04,.018)
 // Access point
 const tx=group(root,-2.86,0,0)
 shadow(tx,.09,-.09,3.1,2.95,.77);shadow(tx,0,0,2.25,2.2,.88)
 cyl(tx,ink,0,.074,0,.91,.14,.95)
 cyl(tx,blue,0,.167,0,.905,.065,.918)
 cyl(tx,white,0,.276,0,.83,.16,.91)
 ring(tx,bright,0,.36,0,.72,.025)
 cyl(tx,0xb7c7df,0,.357,0,.57,.03)
 box(tx,navy,0,.55,0,1.08,.38,.91,.12)
 box(tx,0xf5f9ff,0,.804,0,1.14,.65,.95,.15,4)
 box(tx,blue,0,.85,.474,.62,.345,.034,.016)
 for(let n=0;n<3;n++)box(tx,led,-.24+n*.19,.457,.456,.1,.042,.024,.01)
 // Wi-Fi glyph on the access point
 for(let n=1;n<3;n++){
   const a=mesh(tx,new T.TorusGeometry(.09*n,.016,8,28,1.77),basic(0xffffff),0,.76,.5)
   a.rotation.z=(pi-1.77)/2
 }
 ball(tx,basic(0xffffff),0,.76,.51,.027)
 for(let s of [-1,1]){
   const stalk=group(tx,s*.399,1.08,-.13)
   stalk.rotation.z=-s*.18
   cyl(stalk,steel,0,.1,0,.086,.2)
   cyl(stalk,navy,0,.44,0,.058,.64)
   cyl(stalk,bright,0,.687,0,.062,.059)
   ball(stalk,navy,0,.76,0,.058)
 }
 for(let i=0;i<5;i++)box(tx,steel,0,1.132,-.22+i*.099,.35,.006,.035)
 for(const x of [-1,1])for(let n=0;n<4;n++)box(tx,ink,x*.57,.79,-.205+n*.123,.014,.235,.037,.005)
 const wall=group(root)
 const wallShade=shadow(root,.22,-.11,1.95,5.7,.74)
 const stone=[0xe78965,0xee916b,0xe68158,0xdf754f,0xf09875]
 function buildWall(material,cm){
   wall.traverse(m=>m.geometry?.dispose());wall.clear()
   wall.visible=wallShade.visible=cm>0
   if(!cm)return
   const d=.12+cm*.0125,h=2.09,w=3.78
   box(wall,steel,0,.064,0,d+.19,.12,w+.12,.04)
   if(material===1){
     box(wall,0xe5c9b9,0,h/2+.1,0,d-.048,h-.035,w-.045)
     for(let j=0;j<8;j++){
       const len=w/5
       for(let i=0;i<5+j%2;i++){
         let l=Math.max(-w/2,-w/2+(i-.5*(j%2))*len),r=Math.min(w/2,-w/2+(i+1-.5*(j%2))*len)
         box(wall,stone[(7*i+j*3+j*i)%stone.length],0,(j+.5)*h/8+.11,(l+r)/2,d,h/8-.019,r-l-.021,.019,1)
       }
     }
   }else if(material===0){
     for(let i=0;i<10;i++){
       const z=(i-4.5)*w/10
       box(wall,[0xe7b56e,0xeebe7c,0xdba566][i%3],0,h/2+.11,z,d,h,w/10-.011,.016,1)
       for(let k=0;k<3;k++)box(wall,0xb88552,-d/2,.56+((k+i)%3)*.51,z+(k-1)*.077,.006,.41+k*.11,.007)
     }
   }else{
     for(let i=0;i<3;i++)for(let j of [-1,1]){
       let z=(i-1)*w/3, y=h/2+.11+h/4*j
       box(wall,0xabb7c6,0,y,z,d,h/2-.012,w/3-.013,.012,1)
       for(let k of [-1,1])for(let v of [-1,1])cyl(wall,0x6f7e91,-d/2,y+v*.345,z+k*.45,.036,.009,.036,10).rotation.z=pi/2
     }
   }
   for(let side of [-1,1]){
    box(wall,ink,0,.137,side*(w/2+.015),d+.09,.23,.09,.024)
    box(wall,0xf5c158,0,.14,side*(w/2+.063),d*.58,.05,.01)
   }
   mergeSolid(wall)
 }
 // Combine rigid pieces so the headset has few draw calls.
 function mergeSolid(p){
   const buckets=new Map()
   for(const m of p.children.slice()){
     if(!m.isMesh||m.material.transparent||m.material.map)continue
     m.updateMatrix()
     const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry
     g.applyMatrix4(m.matrix)
     const key=m.material.isMeshBasicMaterial?'flat':'lit'
     if(!buckets.has(key))buckets.set(key,{pos:[],normal:[],color:[]})
     const b=buckets.get(key),a=g.attributes,col=m.material.color
     for(let k=0;k<a.position.array.length;k+=3){
      b.pos.push(a.position.array[k],a.position.array[k+1],a.position.array[k+2])
      b.normal.push(a.normal.array[k],a.normal.array[k+1],a.normal.array[k+2])
      b.color.push(col.r,col.g,col.b)
     }
     p.remove(m);g.dispose();m.geometry.dispose()
   }
   for(const [key,b] of buckets){
     const g=new T.BufferGeometry()
     for(const [name,arr] of [['position',b.pos],['normal',b.normal],['color',b.color]])g.setAttribute(name,new T.Float32BufferAttribute(arr,3))
     mesh(p,g,key==='flat'?mergedFlat:mergedLit)
   }
 }
 const mergedFlat=new T.MeshBasicMaterial({vertexColors:true}),mergedLit=new T.MeshStandardMaterial({vertexColors:true,roughness:.66,metalness:.055})
 mergeSolid(tx);mergeSolid(floor)
 // Animated courier robot, floor track and three search pads
 const track=group(root)
 for(let i=0;i<50;i++){
  const a=i/50*tau
  const p=box(track,amber,2.55+.58*Math.sin(a*2),.019,1.26*Math.sin(a),.108,.008,.033)
  p.rotation.y=-Math.atan2(1.26*Math.cos(a),1.16*Math.cos(2*a))
 }
 mergeSolid(track)
 const pads=Array.from('ABC',(letter,i)=>{
  const p=group(root,2.56,0,(i-1)*1.46)
  const pad=cyl(p,0xb7cee9,0,.05,0,.63,.1)
  ring(p,bright,0,.104,0,.55,.013)
  const tex=texture(128,128,c=>{c.font='bold 92px Arial';c.fillStyle='#fff';c.textAlign='center';c.fillText(letter,64,99)})
  decal(p,tex,0,.104,0,.88,.88)
  return pad
 })
 const bot=group(root),body=group(bot),head=group(body,0,1.23,0)
 shadow(bot,0,0,1.93,1.39,.69);shadow(bot,.08,-.03,1.36,1.1,.49)
 ring(bot,amber,0,.026,0,.72,.021)
 const legs=[],arms=[]
 for(const s of [-1,1]){
   const leg=group(bot,s*.205,.46,0);legs.push(leg)
   cyl(leg,ink,0,-.155,0,.094,.36)
   box(leg,orange,0,-.317,.035,.329,.207,.456,.072)
   box(leg,ink,0,-.411,.035,.339,.082,.478,.04)
   const arm=group(body,.42*s,.811,0);arms.push(arm)
   ball(arm,ink,0,0,0,.121)
   box(arm,orange,0,-.147,0,.211,.318,.266,.095)
   ball(arm,navy,0,-.335,.011,.106)
   cyl(head,orange,.54*s,0,0,.154,.115).rotation.z=pi/2
   cyl(head,white,.6*s,0,0,.086,.028).rotation.z=pi/2
   mergeSolid(arm);mergeSolid(leg)
 }
 box(body,orange,0,.692,0,.716,.531,.538,.135,3)
 box(body,0xffeee0,0,.693,.257,.445,.254,.058,.029)
 box(body,ink,0,.706,.296,.278,.075,.03,.015)
 box(body,led,-.037,.706,.314,.161,.032,.016,.005)
 cyl(body,ink,0,.967,0,.179,.17)
 box(head,orange,0,0,0,1.083,.637,.702,.21,5)
 box(head,black,0,0,.26,.938,.5,.31,.152,5)
 for(let s of [-1,1])box(head,led,s*.198,.019,.423,.087,.189,.04,.02,3)
 cyl(head,ink,.25,.421,-.035,.023,.264)
 ball(head,orange,.25,.565,-.035,.085)
 mergeSolid(body);mergeSolid(head)
 // Horizontal signal slice. The chosen site is sampled by the same model as the plot.
 top.name='signal-floor'
 const coverage=texture(882,483,()=>{})
 const palette=Lab.colors.map(hex=>[1,3,5].map(k=>parseInt(hex.slice(k,k+2),16)))
 const ramp=Array.from({length:501},(_,n)=>{
   const i=Math.min(4,Math.floor(n/100)),a=n/100-i
   return 'rgb('+palette[i].map((v,k)=>Math.round(v+(palette[i+1][k]-v)*a)).join(',')+')'
 })
 let cached=''
 function paintField(s){
   const code=[s.cm,s.mat,s.band].join('/')
   if(code===cached)return
   const c=coverage.image.getContext('2d')
   const w=882,h=483
   for(let j=0;j<h;j+=3)for(let i=0;i<w;i+=3){
     const n=Lab.field(s,(i+1.5-w/2)/100,(j+1.5-h/2)/100)
     c.fillStyle=ramp[Math.round(n*5)];c.fillRect(i,j,3,3)
   }
   c.fillStyle='rgba(255,255,255,.25)'
   for(let x=41;x<w;x+=50)c.fillRect(x,0,1.3,h)
   for(let y=41;y<h;y+=50)c.fillRect(0,y,w,1.3)
   c.strokeStyle='rgba(255,255,255,.6)';c.lineWidth=2;c.strokeRect(4,4,w-8,h-8)
   coverage.needsUpdate=true;cached=code
 }
 // A single mesh for all circular wavefronts, clipped to the tabletop.
 const steps=128,fronts=16
 const surface=new T.BufferGeometry(),radii=new T.BufferAttribute(new Float32Array(fronts*steps*2*3),3)
 const indices=[],dirs=Array.from({length:steps},(_,i)=>[Math.cos(tau*i/steps),Math.sin(tau*i/steps)])
 for(let k=0;k<fronts;k++)for(let j=0;j<steps;j++){
   const a=2*(k*steps+j),b=2*(k*steps+(j+1)%steps)
   indices.push(a,b,b+1,b+1,a+1,a)
 }
 surface.setIndex(indices);surface.setAttribute('position',radii)
 surface.setAttribute('normal',new T.BufferAttribute(new Float32Array(radii.array.length),3))
 const ripples=mesh(root,surface,basic(0xffffff,.68))
 ripples.frustumCulled=false
 const marker=group(root)
 const rim=basic(0x102549),chalk=basic(0xffffff)
 ring(marker,rim,0,.07,0,.18,.044)
 ring(marker,chalk,0,.085,0,.18,.026)
 cyl(marker,rim,0,.334,0,.03,.64)
 ball(marker,rim,0,.66,0,.113);ball(marker,chalk,0,.717,0,.079)
 mergeSolid(marker)
 function mapMode(s){
   const show=s.map&&!s.game
   if(show)paintField(s)
   top.material.map=show?coverage:grid
   ripples.visible=show;marker.visible=show&&!!s.probe
   if(marker.visible)marker.position.set(s.probe[0],0,s.probe[1])
   if(!show)return
   const count=s.band?16:9
   for(let k=0;k<fronts;k++){
     if(k>=count){radii.array.fill(0,k*steps*6,(k+1)*steps*6);continue}
     const r=(k*8/count+s.t*1.03)%8
     for(let j=0;j<steps;j++){
       const [dx,dz]=dirs[j],id=2*(k*steps+j)
       const x=Math.max(-4.38,Math.min(4.38,-2.86+r*dx))
       const z=Math.max(-2.39,Math.min(2.39,r*dz))
       const width=(.013+Lab.field(s,x,z)*.00046)*Math.min(1,4*r)
       radii.setXYZ(id,x,.012,z)
       radii.setXYZ(id+1,Math.max(-4.38,Math.min(4.38,-2.86+(r+width)*dx)),.012,Math.max(-2.39,Math.min(2.39,(r+width)*dz)))
     }
   }
   radii.needsUpdate=true
 }
 // Transverse wavefronts. Their density and brightness encode the control settings.
 const waves=[]
 const waveGeo=new T.TorusGeometry(1,.018,7,72)
 for(let i=0;i<14;i++){
   const m=mesh(root,waveGeo,basic(0x1d63ff,.75))
   m.rotation.y=pi/2;waves.push(m)
 }
 const pulse=texture(256,64,(c,w,h)=>{
   const g=c.createLinearGradient(0,0,0,h)
   g.addColorStop(0,'#4682ff00');g.addColorStop(.45,'#4184ff75');g.addColorStop(.5,'#225df9');g.addColorStop(.55,'#4184ff75');g.addColorStop(1,'#4682ff00')
   c.fillStyle=g;c.fillRect(0,0,w,h)
 })
 const beam=decal(root,pulse,0,1,0,1,.46,.95)
 const beamV=beam.clone();root.add(beamV)
 const points=Array.from({length:6},()=>ball(root,bright,0,1,0,.038))
 let key=''
 function update(s){
   const cm=s.game?25:s.cm,matId=s.game?1:s.mat,newKey=cm+':'+matId
   if(key!==newKey){key=newKey;buildWall(matId,cm)}
   mapMode(s)
   const pos=Lab.robot(s)
   bot.visible=!!pos;track.visible=!s.game
   pads.forEach((pad,i)=>{
     pad.parent.visible=s.game
     pad.material=mat(s.reveal&&s.target===i?0x16b69c:s.zone===i?0x3560ed:0x9eaecc)
   })
   if(pos){
     const step=s.game?0:Math.sin(s.t*5)
     bot.position.set(pos.x,s.game?.113:.017,pos.z)
     bot.rotation.y=-.83+.18*Math.sin(s.t*1.03)
     body.position.y=.045*Math.abs(step);head.rotation.z=.067*Math.sin(s.t*2)
     legs[0].rotation.x=step*.46;legs[1].rotation.x=-step*.46
     arms[0].rotation.x=-step*.51;arms[1].rotation.x=step*.51
   }
   const inMap=s.map&&!s.game
   beam.visible=beamV.visible=!inMap
   points.forEach(p=>p.visible=!inMap)
   if(inMap){waves.forEach(w=>w.visible=false);return}
   const end=s.game?{x:2.56,z:(s.zone-1)*1.46}:pos
   const dx=end.x+2.86,dir=Math.atan2(end.z,dx),len=Math.hypot(dx,end.z)
   beam.position.set(-2.86+dx/2,.975,end.z/2);beam.rotation.order='YXZ';beam.rotation.y=-dir;beam.scale.x=len
   beamV.position.copy(beam.position);beamV.rotation.set(0,-dir,0);beamV.scale.x=len
   const count=(!s.game&&s.band)?14:9, power=Lab.signal(s)/100
   points.forEach((p,i)=>{
     let u=(i/6+s.t*.56)%1
     p.position.set(-2.86+u*dx,.975,end.z*u)
     p.scale.setScalar(p.position.x>0?power+.25:1)
   })
   waves.forEach((w,i)=>{
     w.visible=i<count;if(!w.visible)return
     const u=((i+s.t*1.25)%count)/count,x=-2.86+dx*u
     w.position.set(x,.975,end.z*u)
     w.rotation.y=pi/2-dir
     const rad=(.2+.67*Math.sin(pi*u))*(x>0?.56+power*.4:1)
     w.scale.setScalar(rad);w.material.opacity=(x>0?.14+power*.73:.86)*Math.min(1,6*u,8*(1-u))
   })
   beamV.material.opacity=beam.material.opacity=.35+.44*power
 }
 let width=1,height=1
 function resize(w,h){
   width=w;height=h;if(!renderer)return;renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1))
   renderer.setSize(w,h,false)
 }
 function project(x,y,z){
   const p=new V(x,y,z).project(camera)
   return [(1+p.x)*width/2,(1-p.y)*height/2]
 }
 function pick(x,y){
   const ray=new T.Raycaster()
   ray.setFromCamera({x,y},camera)
   return Lab.floorHit(ray.ray.origin.toArray(),ray.ray.direction.toArray())
 }
 function draw(s,view){
   const {angle:a,pitch:b,zoom}=view
   const ratio=width/height
   const extentX=9*Math.abs(Math.cos(a))+5*Math.abs(Math.sin(a)),extentY=(9*Math.abs(Math.sin(a))+5*Math.abs(Math.cos(a)))*Math.sin(b)
   const w=Math.max(extentX*1.065,(extentY+2.65)*ratio)*.5/zoom
   camera.left=-w;camera.right=w;camera.top=w/ratio;camera.bottom=-w/ratio
   camera.updateProjectionMatrix()
   camera.position.set(-16*Math.sin(a)*Math.cos(b),.52+16*Math.sin(b),16*Math.cos(a)*Math.cos(b));camera.lookAt(0,.52,0);camera.updateMatrixWorld()
   update(s)
   if(renderer)renderer.render(scene,camera)
   else softwareDraw(scene,camera,width,height)
   return [project(-2.86,1.99,0),s.game&&!s.reveal?project(2.56,1.48,(s.zone-1)*1.46):project(bot.position.x,2.02,bot.position.z)]
 }
 return {draw,pick,update,resize,root,scene,camera,renderer,texture,under}
}
