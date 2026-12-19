'use strict';
// Live Wi-Fi readings from the relay (relay/ozvena-relay.mjs). Pure functions first, so the relay
// and the tests validate messages with the same code; connect() is the only part that needs a browser.
//
// Wire format v1, sent through Join as the command text "ozvena=:=<json>":
//  {"v":1,"src":"router","t":<ms of the last sample>,"dt":<ms between samples>,
//   "rssi":{"<link>":[-52,-53,null,...]},      measured dBm per link (null = no reading)
//   "motion":{"<link>":[0.1,0.7,...]}}         0..1 motion score from a CSI-capable device
// The relay adds receive time "rt" and SSE send time "st" (milliseconds on the same clock).
const Live=(()=>{
 const NAME=/^[A-Za-z0-9_.-]{1,32}$/
 const MAX_LINKS=16,MAX_SAMPLES=120,KEEP_MS=120000
 function series(obj,ok){
   if(obj===undefined)return {}
   if(!obj||typeof obj!=='object'||Array.isArray(obj))throw new Error('series must be an object')
   const out={},keys=Object.keys(obj)
   if(keys.length>MAX_LINKS)throw new Error('too many links')
   for(const k of keys){
     const a=obj[k]
     if(!NAME.test(k))throw new Error('bad link name')
     if(!Array.isArray(a)||!a.length||a.length>MAX_SAMPLES)throw new Error('bad sample list')
     if(!a.every(v=>v===null||(typeof v==='number'&&ok(v))))throw new Error('sample out of range')
     out[k]=a.slice()
   }
   return out
 }
 // Returns a normalised copy, or throws with a short reason. Input is untrusted.
 function validate(m){
   if(typeof m==='string'){
     m=JSON.parse(m.startsWith('ozvena=:=')?m.slice(9):m)
   }
   if(!m||typeof m!=='object'||m.v!==1)throw new Error('not an Ozvena v1 message')
   if(typeof m.src!=='string'||!NAME.test(m.src))throw new Error('bad src')
   if(!Number.isFinite(m.t)||m.t<0)throw new Error('bad t')
   if(!Number.isFinite(m.dt)||m.dt<50||m.dt>60000)throw new Error('bad dt')
   const rssi=series(m.rssi,v=>v>=-120&&v<=0),motion=series(m.motion,v=>v>=0&&v<=1)
   if(!Object.keys(rssi).length&&!Object.keys(motion).length)throw new Error('no readings')
   const out={v:1,src:m.src,t:m.t,dt:m.dt,rssi,motion}
   if(Number.isFinite(m.rt))out.rt=m.rt
   if(Number.isFinite(m.st))out.st=m.st
   return out
 }
 // dBm to the 0-100 % scale of the lab: -90 dBm and below is 0 %, -30 dBm and above is 100 %.
 const percent=dbm=>Math.max(0,Math.min(100,Math.round((dbm+90)*100/60)))
 const fresh=()=>({links:{},order:[]})
 // Adds a validated message. now = receiver clock (ms). Returns the keys that got new samples.
 function ingest(store,m,now){
   const received=m.rt??now
   const transit=Math.max(0,Math.min(30000,received-m.t))
   const replay=Math.max(0,(m.st??received)-received),touched=[]
   for(const [kind,group] of [['rssi',m.rssi],['m',m.motion]])for(const [name,values] of Object.entries(group)){
     const key=m.src+'/'+name
     let link=store.links[key]
     if(!link){link=store.links[key]={key,name,src:m.src,pts:[]};store.order.push(key)}
     values.forEach((v,i)=>{
       if(v===null)return
       const offset=(values.length-1-i)*m.dt
       const at=now-transit-replay-offset, sample=m.t-offset
       // Match the sensor's timestamp, independent of browser and SSE delivery jitter.
       let p=link.pts.find(q=>q.sample===sample)
       if(!p){p={at,sample};link.pts.push(p)}
       p[kind]=v
     })
     link.pts.sort((a,b)=>a.at-b.at)
     while(link.pts.length&&link.pts[0].at<now-KEEP_MS)link.pts.shift()
     link.seen=now
     if(!touched.includes(key))touched.push(key)
   }
   return touched
 }
 // Without a motion score from the device, motion is estimated from how much RSSI wobbles:
 // a person moving through the path between router and phone makes it fluctuate by several dB.
 function motion(link,now,windowMs=8000){
   const recent=link.pts.filter(p=>p.at>now-windowMs)
   const scored=recent.filter(p=>p.m!==undefined)
   if(scored.length)return {score:scored[scored.length-1].m,from:'csi'}
   const r=recent.filter(p=>p.rssi!==undefined).map(p=>p.rssi)
   if(r.length<4)return null
   const mean=r.reduce((a,b)=>a+b,0)/r.length
   const sd=Math.sqrt(r.reduce((a,b)=>a+(b-mean)**2,0)/(r.length-1))
   return {score:Math.max(0,Math.min(1,(sd-.7)/2.5)),sd,from:'rssi'}
 }
 // Value shown in the lab for one sample: signal strength if measured, else the motion score.
 const value=p=>p.rssi!==undefined?percent(p.rssi):p.m!==undefined?Math.round(100*p.m):null
 function summary(store,key,now){
   const link=store.links[key]
   if(!link||!link.pts.length)return null
   const last=link.pts[link.pts.length-1],withRssi=[...link.pts].reverse().find(p=>p.rssi!==undefined)
   const age=Math.max(0,now-last.at)/1000,stale=age>=30
   return {key,name:link.name,src:link.src,rssi:withRssi?.rssi??null,value:value(last),age,stale,motion:stale?null:motion(link,last.at)}
 }
 // Browser only. base = '' for the page's own origin, or the relay's https://host:port.
 function connect(base,onMessage,onState){
   if(typeof EventSource==='undefined')return null
   const es=new EventSource(base.replace(/\/$/,'')+'/ozvena/stream')
   es.addEventListener('m',e=>{try{onMessage(validate(JSON.parse(e.data)))}catch{}})
   es.onopen=()=>onState?.('open')
   es.onerror=()=>onState?.(es.readyState===2?'closed':'retry')
   return es
 }
 return {validate,percent,fresh,ingest,motion,value,summary,connect,NAME}
})()
if(typeof module==='object'&&module.exports)module.exports=Live
