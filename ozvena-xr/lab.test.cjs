const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), vm = require('node:vm')
const page=fs.existsSync('dist/index.html')?fs.readFileSync('dist/index.html','utf8'):''
const code=(page.match(/<script id="lab">([\s\S]*?)<\/script>/)||[])[1]
const ctx=vm.createContext({})
function lab(){
  assert.ok(code,'The offline file must provide a simulation')
  return vm.runInContext(code+'\nLab',vm.createContext({}))
}
test('increasing density, thickness or frequency weakens the same link',()=>{
 const l=lab(), s=l.fresh()
 const at=patch=>l.signal({...s,...patch},0)
 assert.ok(at({mat:0})>at({mat:1}) && at({mat:1})>at({mat:2}))
 assert.ok(at({cm:10})>at({cm:40}))
 assert.ok(at({band:0})>at({band:1}))
 assert.equal(at({cm:0,mat:2}),at({cm:0,mat:0}))
})
test('pause freezes robot and waveform, resuming advances simulation',()=>{
 const l=lab(),s=l.fresh(),old=l.robot(s)
 l.act(s,'pause');l.tick(s,.42);assert.equal(s.t,0);assert.deepEqual(old,l.robot(s))
 l.act(s,'pause');l.tick(s,.42);assert.ok(s.t>0);assert.notDeepEqual(old,l.robot(s))
})
test('a challenge round hides the bot, best echo reveals its zone and double guesses never score twice',()=>{
 const l=lab(),s=l.fresh()
 l.act(s,'game')
 for(let i=0;i<5;i++){
   assert.equal(s.round,i+1); assert.equal(l.robot(s),null)
   let p=[0,1,2].map(n=>{l.act(s,'zone'+n);return l.signal(s,1)})
   const answer=p.indexOf(Math.max(...p))
   assert.equal(answer,s.target)
   l.act(s,'zone'+answer);l.act(s,'guess');l.act(s,'guess')
   assert.equal(s.score,i+1);assert.ok(l.robot(s));l.act(s,'next')
 }
 assert.equal(s.done,true);assert.equal(s.score,5)
 l.act(s,'game');assert.equal(s.score,0);assert.equal(s.round,1)
 l.act(s,'lab');assert.equal(s.game,false)
})
test('incorrect guess gives no point and exit restores lab settings',()=>{
 const l=lab(),s=l.fresh();l.act(s,'mat2');l.act(s,'band1');l.act(s,'thicker')
 const cm=s.cm; l.act(s,'game');l.act(s,'zone'+((s.target+1)%3));l.act(s,'guess')
 assert.ok(s.reveal);assert.equal(s.score,0)
 l.act(s,'lab');assert.equal(s.mat,2);assert.equal(s.cm,cm);assert.equal(s.band,1)
})
test('XR ray only hits forward and inside panel bounds',()=>{
 const l=lab()
 assert.deepEqual([...l.hit([0,0,0],[0,0,-1],2,0,2,1)],[.5,.5])
 assert.equal(l.hit([0,0,0],[0,0,1],2,0,2,1),null)
 assert.equal(l.hit([0,0,0],[1,0,-1],2,0,2,1),null)
})
test('the 3D model contains finite mesh positions for every wall and game state without a GPU',()=>{
 const T=require('./dist/three.min.js')
 const env=vm.createContext({THREE:T,Lab:lab(),document:{createElement:()=>({getContext:()=>new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(target,key)=>target[key]||(()=>{})})})}})
 const source=['rounded','scene'].map(k=>fs.readFileSync('dist/'+k+'.js','utf8')).join('\n')
 const build=vm.runInContext(source+'\ncreateScene',env)
 const model=build(null),s=env.Lab.fresh()
 for(const mat of [0,1,2,1]){
  s.mat=mat;model.update(s);model.scene.updateMatrixWorld()
  const b=new T.Box3().setFromObject(model.root)
  assert.ok(b.max.y>2&&b.max.y<3);assert.ok(b.min.x<=-4.49&&b.max.x>=4.49)
 }
 env.Lab.act(s,'game');model.update(s)
 env.Lab.act(s,'guess');model.update(s);model.scene.updateMatrixWorld()
 assert.ok(new T.Box3().setFromObject(model.root).max.y>2)
})
function controls(){
 const raw=fs.readFileSync('dist/xr.js','utf8').split('// Session lifecycle')[0]
 const env=vm.createContext({Lab:lab()})
 vm.runInContext(raw,env)
 assert.equal(typeof env.panelActions,'function')
 return env
}
test('in-world controls do not overlap and point to the intended action',()=>{
 const env=controls(),s=env.Lab.fresh()
 for(const a of ['lab','game','guess','next']){
   env.Lab.act(s,a)
   const buttons=env.panelActions(s),keys=buttons.map(b=>b.action)
   assert.ok(keys.includes('exit')&&keys.includes('lab')&&keys.includes('game'))
   if(!s.game)assert.ok(keys.includes('thicker')&&keys.includes('band1')&&keys.includes('mat0'))
   else assert.ok(keys.includes(s.reveal?'next':'guess'))
   for(const b of buttons){
    assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=1440&&b.y+b.h<=600)
    for(const dx of [.05,.95])for(const dy of [.05,.95])
      assert.equal(env.findButton(buttons,[(b.x+b.w*dx)/1440,(b.y+b.h*dy)/600]),b.action)
   }
 }
})
test('the hidden robot label follows the scanned pad rather than the previous round',()=>{
 const T=require('./dist/three.min.js'),env=vm.createContext({THREE:T,Lab:lab(),softwareDraw:()=>{},document:{createElement:()=>({getContext:()=>new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(target,key)=>target[key]||(()=>{})})})}})
 const source=['rounded','scene'].map(k=>fs.readFileSync('dist/'+k+'.js','utf8')).join('\n')
 const build=vm.runInContext(source+'\ncreateScene',env),g=build(null),s=env.Lab.fresh(),v={angle:.54,pitch:.49,zoom:1}
 g.resize(900,600)
 env.Lab.act(s,'game');env.Lab.act(s,'zone0')
 const a=g.draw(s,v)[1]
 env.Lab.act(s,'zone2')
 const b=g.draw(s,v)[1]
 assert.ok(b[0]>a[0]+50&&b[1]>a[1]+50)
})
test('VR controller selection works after a 90 degree turn, then returns the table to desktop space',()=>{
 const T=require('./dist/three.min.js'),L=lab(),state=L.fresh(),session={inputSources:[{targetRaySpace:{}}]}
 const paint=new Proxy({},{get:(t,k)=>t[k]||(()=>{})}),g={scene:new T.Scene(),root:new T.Group(),under:{visible:true},renderer:{xr:{getReferenceSpace:()=>({})},render:()=>{}},update:()=>{}}
 const env=vm.createContext({THREE:T,Lab:L,state,xrSession:session,advance:()=>{},graph:()=>{},act:a=>L.act(state,a),document:{createElement:()=>({getContext:()=>paint})}})
 const rig=vm.runInContext(fs.readFileSync('dist/xr.js','utf8').split('const enter=')[0]+'\nmakeRig',env)(g)
 const head=new T.Matrix4().makeRotationY(Math.PI/2).setPosition(1,.15,-.5)
 const pose=m=>({transform:{matrix:m.toArray()}})
 function select(x,y){
  const to=new T.Vector3((x/1440-.5)*2.04,.33+(.5-y/600)*.85,-2.1).normalize()
  const controller=head.clone().multiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,-1),to)))
  const frame={getViewerPose:()=>pose(head),getPose:()=>pose(controller),session}
  rig.frame(100,frame);rig.select({frame,inputSource:session.inputSources[0]})
 }
 select(1250,180);assert.equal(state.mat,2)
 select(1160,415);assert.equal(state.band,1)
 select(928,60);assert.ok(state.game)
 select(605,360);assert.equal(state.zone,0)
 select(688,494);assert.ok(state.reveal)
 rig.cleanup();assert.equal(g.root.parent,g.scene);assert.equal(g.root.scale.x,1);assert.equal(g.root.position.length(),0)
})
test('changing zones refreshes the number and strength indicator in the same event',()=>{
 const L=lab(),state=L.fresh()
 L.act(state,'game')
 const elems={},canvas=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(target,key)=>target[key]||(()=>{})})
 const env=vm.createContext({Lab:L,state,$:selector=>elems[selector]??={style:{setProperty(){}},setAttribute(){},dataset:{}},$$:()=>[],plot:{getContext:()=>canvas,width:200,height:100},ping:()=>{},svg:()=>'',letter:n=>'ABC'[n]})
 const js=fs.readFileSync('dist/app.js','utf8')
 vm.runInContext(js.slice(js.indexOf('function message'),js.indexOf("$$('[data-do]')"))+js.slice(js.indexOf('function graph'),js.indexOf('function resize')),env)
 env.act('zone'+((state.target+1)%3));env.act('zone'+state.target)
 assert.equal(elems['#badge']?.textContent,'Silná')
 assert.ok(Number(elems['#percent']?.textContent)>75)
})
