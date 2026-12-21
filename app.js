'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const symbols={
 map:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17',
 waves:'M3 8q2-3 5-1t7 0 6 0M3 13q2-3 5-1t7 0 6 0M3 18q2-3 5-1t7 0 6 0',
 lab:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10',
 target:'M22 12a10 10 0 1 1-10-10 10 10 0 0 1 10 10M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 12h.01',
 mute:'M11 4 5 9H2v6h3l6 5zM16 9l6 6m-6 0 6-6',
 sound:'M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2.2m0 3h.01',
 vr:'M6 5h12q3 0 3.5 3l1 7q.5 4-3 4H17q-1.6 0-3.1-2.6Q12 13 10.1 16.4 8.6 19 7 19H4.5q-3.5 0-3-4l1-7Q3 5 6 5ZM7 11h.3m9.4 0h.3',
 move:'M2 12h20m-3 3 3-3-3-3M5 9l-3 3 3 3M12 2v20m-3-3 3 3 3-3M15 5l-3-3-3 3',
 pause:'M8 5v14M16 5v14',play:'M7 4v16l12-8z',minus:'M5 12h14',plus:'M5 12h14M12 5v14',
 home:'M3 9V4h5M16 4h5v5M3 15v5h5m8 0h5v-5M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 signal:'M3 19v-3m6 3v-7m6 7V8m6 11V4',
 settings:'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h3m4 0h11M10 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 reset:'M3 5v6h6M3.3 11a9 9 0 1 1 2.4 7',close:'M6 6l12 12m0-12L6 18'
}
function svg(key){
 const w=key==='signal'||key==='pause'?3.1:1.9
 return '<svg aria-hidden="true" width="'+(key==='vr'?23:20)+'" height="21" viewBox="0 0 24 24" fill="'+(key==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+symbols[key]+'"/></svg>'
}
$$('[data-icon]').forEach(n=>{n.insertAdjacentHTML('afterbegin',svg(n.dataset.icon));if(n.title)n.setAttribute('aria-label',n.title)})
const swatches=[['#ffdaa2','#ecb76d','#be8141','M5 16l29-11M5 22l29-11M5 28l29-11M12 30l22-8M16 14l4-1M23 23l7-3'],['#ffae84','#ef8050','#bd5733','M5 17l29-11M5 24l29-11M6 31l28-11M16 13v7m11-11v7M10 22v7m11-11v7M16 27v7m11-11v7'],['#d6dfe8','#a7b5c5','#798ea5','M20 11v22M5 25l29-11M11 19h1m11-5h1M16 27h1m12-6h1']]
$$('.materials button').forEach((el,i)=>{
 const [a,b,c,d]=swatches[i]
 el.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 52 43"><path fill="'+a+'" d="M5 13 34 2l13 6-29 12z"/><path fill="'+c+'" d="M5 13l13 7v21L5 34z"/><path fill="'+b+'" d="M18 20 47 8v21L18 41z"/><path transform="translate(13 7)" d="'+d+'" stroke="'+(i===1?'#fff0dd':c)+'" fill="none" stroke-width="1.15"/><path d="M5 20l13 7M5 27l13 7" stroke="'+(i===1?'#fbd4b8':a)+'" opacity=".8"/></svg>')
})
const state=Lab.fresh(),initial={angle:.54,pitch:.49,zoom:1},view={...initial}
const vp=$('#viewport'),plot=$('#plot'),mats=['Dřevo','Cihla','Beton'],letter=i=>'ABC'[i]
let graphics=null,xrSession=null,sound=false,audio=null,last=0,frameId=0
graphics=createScene($('#scene'))
if(!graphics.renderer){
 $('#flat').hidden=false;$('#scene').hidden=true
}
function ping(freq=540){
 if(!sound||!audio)return
 const g=audio.createGain(),o=audio.createOscillator(),t=audio.currentTime
 o.connect(g);g.connect(audio.destination);o.frequency.value=freq
 g.gain.setValueAtTime(.043,t);g.gain.exponentialRampToValueAtTime(.0001,t+.19)
 o.start();o.stop(t+.21)
}
function message(s){
 if(s.done)return 'Správné tipy: '+s.score+' z 5. '+(s.score===5?'Výborně! Našel jsi robota v každém kole.':'Příště porovnej všechny tři odezvy.')
 if(s.reveal)return (s.zone===s.target?'Správně! ':'Tentokrát vedle. ')+'Robot je v zóně '+letter(s.target)+'.'
 return 'Přepínej zóny A, B a C. Tam, kde je odezva nejsilnější, se skrývá robot. Potvrď svůj tip.'
}
// Live readings (live.js). live.store stays null until a relay is found, and the lab works as before.
const live={store:null,key:null,state:'off'}
function liveName(){return live.store&&live.key?live.store.links[live.key].name:''}
function liveDetails(){
 const sum=live.key&&Live.summary(live.store,live.key,Date.now())
 if(!sum)return {source:'Čekám na data',status:live.state==='open'?'Relé připojeno · čekám na Join':'Připojuji se k relé…'}
 const age=sum.age<2?'právě teď':'před '+Math.round(sum.age)+' s'
 const signal=sum.rssi===null?'':sum.rssi+' dBm · '
 const movement=sum.motion?'Pohyb: '+(sum.motion.score>=.5?'ano':sum.motion.score>=.2?'možná':'ne')+(sum.motion.from==='rssi'?' (odhad z RSSI)':' (CSI)'):''
 const status=[sum.stale?'Neaktuální':movement,live.state!=='open'?'Relé odpojeno':''].filter(Boolean).join(' · ')
 return {source:sum.src+' / '+sum.name,reading:signal+age,status,stale:sum.stale}
}
function feedLive(){
 const link=live.store?.links[live.key]
 if(!state.live)return
 // Rebuild from the complete window so a replay cannot extend the graph.
 state.feed=[];state.motion=null
 if(!link?.pts.length)return
 const newest=link.pts[link.pts.length-1].at
 const pts=link.pts.filter(p=>p.at>newest-10000).map(p=>({age:(newest-p.at)/1000,v:Live.value(p)}))
 Lab.feed(state,pts,Live.motion(link,newest)?.score??null)
}
const actionLabel=s=>s.done?'Hrát znovu':s.reveal?(s.round===5?'Výsledek':'Další kolo'):'Potvrdit zónu '+letter(s.zone)
const actionKey=s=>s.done?'game':s.reveal?'next':'guess'
function sync(){
 const s=state
 $('#layers').hidden=s.game
 $('#legend').hidden=!s.map||s.game
 $('#viewhint').hidden=s.map&&!s.game
 $('#follow').hidden=s.game||!s.probe
 $('#timebar').hidden=$('#settings').hidden=s.game;$('#challenge').hidden=!s.game
 $('#flag').textContent=s.game?'Výzva • simulace':s.live?'Živá data přes Join':'Simulace Wi-Fi'
 $('#title').textContent=s.game?'Najdi robota':s.live?'Signál ze sítě':'Signál za zdí'
 $('#subtitle').textContent=s.game?'Prozkoumej tři zóny za zdí pomocí Wi-Fi.':s.live?'Karta ukazuje sílu signálu změřenou tvými zařízeními. Mapa a robot zůstávají simulací.':s.map?'Klepnutím do mapy umístíš sondu. Tažením otočíš scénu.':'Změň materiál zdi a sleduj, jak vlny za ní slábnou.'
 $('#round').textContent=s.done?'Konec hry':'Kolo '+s.round+' / 5';$('#score').textContent='Body: '+s.score
 $('#msg').textContent=message(s);$('#guess').textContent=actionLabel(s)
 $('.zones').hidden=s.done;$$('.zones button').forEach(el=>el.disabled=s.reveal)
 $('#livebtn').hidden=!live.store
 $('#liveinfo').hidden=!s.live||s.game||!!s.probe
 const measured=s.live&&!s.game&&!s.probe
 $('.ticks span:last-child').textContent=measured?'Poslední vzorek':'Teď'
 plot.setAttribute('aria-label',measured?'Posledních šest sekund měření':'Průběh simulovaného signálu za posledních šest sekund')
 $('#nextlink').hidden=!live.store||live.store.order.length<2
 $('#nextlink').textContent='Další zdroj'
 $('#measure').textContent=s.game?'Odezva zóny '+letter(s.zone):s.probe?'Signál u sondy':s.live?'Živě · '+(liveName()||'čekám na data'):'Signál u robota'
 $('#rx span').textContent=s.game?('Zóna '+letter(s.reveal?s.target:s.zone)):'Robot'
 $('#cm').value=s.cm;$('#cm').style.setProperty('--pct',s.cm*2+'%')
 $('#thick').textContent=s.cm?s.cm+' cm':'Bez zdi'
 $('#speed').textContent=String(s.speed).replace('.',',')+'×'
 $('#play').innerHTML=svg(s.paused?'play':'pause')
 $('#play').title=s.paused?'Pokračovat':'Pozastavit';$('#play').setAttribute('aria-label',$('#play').title)
 meters()
 const chosen=[s.map?'map':'waves',s.game?'game':s.live?'live':'lab','band'+s.band,'mat'+s.mat,'zone'+s.zone]
 $$('nav button,.select button,#layers button').forEach(el=>el.setAttribute('aria-pressed',String(chosen.includes(el.dataset.do))))
}
function act(a){
 if(a==='home'||a==='reset')Object.assign(view,initial)
 if(a==='plus'||a==='minus')view.zoom=Math.max(.65,Math.min(1.75,view.zoom+(a==='plus'?.11:-.11)))
 if(a==='nextlink'&&live.store?.order.length){
   const o=live.store.order;live.key=o[(o.indexOf(live.key)+1)%o.length];state.feed=[]
 }
 Lab.act(state,a)
 if(a==='live'||a==='nextlink')feedLive()
 sync()
 ping(a==='guess'?(state.target===state.zone?990:210):typeof a==='object'?280+Lab.signal(state)*6:a.startsWith('zone')?250+Lab.signal(state)*7:535)
}
$$('[data-do]').forEach(el=>el.onclick=()=>act(el.dataset.do))
$('#guess').onclick=()=>act(actionKey(state))
$('#cm').oninput=e=>{Lab.act(state,{cm:Number(e.target.value)});sync()}
$('#audio').onclick=()=>{
 try{
 audio=audio||new (window.AudioContext||window.webkitAudioContext)()
 audio.resume();sound=!sound;ping(780)
 $('#audio').innerHTML=svg(sound?'sound':'mute')
 $('#audio').title=sound?'Vypnout zvuk':'Zapnout zvuk';$('#audio').setAttribute('aria-label',$('#audio').title)
 }catch{info('Zvuk','Tento prohlížeč neposkytuje přístup ke zvuku.')}
}
function info(title,html){
 $('#dTitle').textContent=title;$('#details').innerHTML=html;$('#dialog').showModal()
}
$('#help').onclick=()=>info('Jak hrát', '<p><b>Mapa signálu.</b> U vysílače bývá signál nejsilnější. Barvy odpovídají stupnici od 0 do 100 %. Bílé kruhy ukazují, kudy se vlny šíří. V režimu Vlny uvidíš spojení s robotem.</p><p><b>Sonda.</b> Klepni na podlahu nebo na ni ve VR namiř a stiskni spoušť. Sonda měří na pevném místě. Přepni frekvenci a porovnej výsledek. Zpět k robotovi obnoví sledování pohybu. Po výběru scény můžeš sondu posouvat také klávesami W, A, S, D a zrušit klávesou R.</p><p><b>Laboratoř.</b> Porovnej dřevo, cihlu a beton. Nastav 0 cm pro pokus bez zdi. Pozastavením zastavíš robota i čas grafu, takže můžeš měnit vždy jen jeden parametr.</p><p><b>Výzva.</b> Vyber zóny A, B a C a porovnej odezvu. Za každý správný tip získáš bod. Hraje se pět kol.</p><p><b>Ovládání.</b> Tažením otáčíš model, tlačítky + a − měníš velikost. Ve VR namiř paprsek ovladače na panel a stiskni spoušť.</p><p><b>Co znamenají procenta?</b> Jde o výukový model. Graf ukazuje šest sekund simulace. U pevné sondy uvidíš i změny po přepnutí frekvence nebo úpravě zdi. Aplikace sama Wi-Fi neměří ani nesleduje lidi.</p><p><b>Živě.</b> Když stránku servíruje relé Ozvěny, objeví se tlačítko Živě. Karta pak ukazuje sílu signálu, kterou změřil tvůj router nebo telefon a poslal ji přes Join. Pohyb se odhaduje z kolísání signálu (RSSI), nebo ho dodá zařízení s CSI. Mapa, zeď a robot zůstávají simulací.</p>')
$('#close').onclick=$('#ok').onclick=()=>$('#dialog').close()
$('#ramp').style.background='linear-gradient(to right,'+Lab.colors.join(',')+')'
let drag=null
vp.onpointerdown=e=>{drag=[e.clientX,e.clientY,view.angle,view.pitch];vp.setPointerCapture(e.pointerId)}
vp.onpointermove=e=>{
 if(!drag)return
 if(Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6&&!drag.moved)return
 drag.moved=true
 view.angle=drag[2]+(e.clientX-drag[0])*.009;view.pitch=Math.min(1.21,Math.max(.14,drag[3]+(e.clientY-drag[1])*.007))
}
vp.onpointercancel=vp.onlostpointercapture=()=>drag=null
vp.onpointerup=e=>{
 const tap=drag&&!drag.moved&&e.isPrimary&&e.button===0
 drag=null
 if(!tap||!state.map||state.game)return
 const bounds=$(graphics.renderer?'#scene':'#flat').getBoundingClientRect()
 const p=graphics.pick(2*(e.clientX-bounds.left)/bounds.width-1,1-2*(e.clientY-bounds.top)/bounds.height)
 if(p)act({probe:p})
}
vp.onkeydown=e=>{
 let a=e.key
 if(state.map&&!state.game&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const key=a.toLowerCase(),move={w:[0,-.25],s:[0,.25],a:[-.25,0],d:[.25,0]}[key]
   if(key==='r')act('follow')
   if(move){const [x,z]=state.probe||[1,0];act({probe:[x+move[0],z+move[1]]})}
 }
 if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','+','-',' '].includes(a))e.preventDefault()
 if(a==='ArrowRight'||a==='ArrowLeft')view.angle+=a==='ArrowLeft'?-.13:.13
 if(a==='ArrowDown'||a==='ArrowUp')view.pitch=Math.max(.14,Math.min(1.21,view.pitch+(a==='ArrowUp'?.09:-.09)))
 if(a==='Home')act('home');if(a==='+')act('plus');if(a==='-')act('minus')
 if(a===' '&&!state.game)act('pause')
}
function graph(c,w,h,s,background){
 if(background){c.fillStyle=background;c.fillRect(0,0,w,h)}
 else c.clearRect(0,0,w,h)
 c.lineWidth=1;c.strokeStyle='#d5dfed';c.setLineDash([4,4])
 for(let i=0;i<4;i++){const y=6+(h-9)*i/3;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
 c.setLineDash([])
 const measured=s.live&&!s.game&&!s.probe
 if(measured&&!s.feed.length)return
 const until=measured?s.feed[s.feed.length-1].t:s.t
 const first=measured?Math.max(0,Math.ceil(150*(1-(until-s.feed[0].t)/6))):0
 const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#2d6dff52');grad.addColorStop(1,'#2d6dff04')
 c.beginPath()
 let end=0
 for(let i=first;i<=150;i++){
   const x=(w-7)*i/150,t=until-6*(150-i)/150
   end=h-4-(h-12)*Lab.signal(s,t)/100
   c.lineTo(x,end)
 }
 c.strokeStyle='#265fff';c.lineJoin='round';c.lineWidth=2.4;c.stroke()
 c.lineTo(w-7,h);c.lineTo((w-7)*first/150,h);c.fillStyle=grad;c.fill()
 c.beginPath();c.arc(w-7,end,4.7,0,2*Math.PI);c.fillStyle='#265fff';c.fill();c.lineWidth=1.6;c.strokeStyle='white';c.stroke()
}
function meters(){
 const n=Lab.signal(state),b=$('#badge')
 if(!state.game){
   const p=Lab.robot(state)
   $('#rx span').textContent='Robot · '+Math.round(Lab.field(state,p.x,p.z))+' %'
 }
 const details=state.live&&!state.probe&&!state.game?liveDetails():null
 const waiting=details&&!details.reading
 $('#percent').textContent=waiting?'—':n
 $('#level span').hidden=!!waiting
 if(details){
   const text=[details.source,details.reading,details.status].filter(Boolean).join(' · ')
   if($('#livetext').textContent!==text)$('#livetext').textContent=text
 }
 b.textContent=n<34?'Slabá':n<68?'Střední':'Silná';b.dataset.state=n<34?'low':n<68?'mid':'high'
 if(waiting||details?.stale){b.textContent=waiting?'Čekám':'Neaktuální';b.dataset.state='mid'}
 const c=plot.getContext('2d');c.setTransform(2,0,0,2,0,0);graph(c,plot.width/2,plot.height/2,state)
}
function resize(){
 if(xrSession)return
 const w=vp.clientWidth,h=Math.round(vp.clientHeight*1.16)
 graphics?.resize(w,h)
 $('#flat').width=w*2;$('#flat').height=h*2
 plot.width=2*plot.clientWidth;plot.height=2*plot.clientHeight
}
new ResizeObserver(resize).observe(vp);new ResizeObserver(resize).observe(plot)
function advance(now){
 const delta=Math.min(.2,Math.max(0,(now-last)/1000));last=now
 if(!$('#dialog').open)Lab.tick(state,delta)
}
let lastGraph=-100
function animate(now){
 if(xrSession)return
 frameId=requestAnimationFrame(animate)
 if(!graphics.renderer&&now-last<50)return
 advance(now)
 const tags=graphics.draw(state,view)
 for(const [i,id] of ['#tx','#rx'].entries()){
   const el=$(id),[x,y]=tags[i]
   el.style.left=x+'px';el.style.top=(y-.08*vp.clientHeight)+'px'
   el.hidden=x<58||x>vp.clientWidth-58||y<(vp.clientWidth<600?55:80)||y>vp.clientHeight*1.1||view.pitch>.95||Math.abs(Math.cos(view.angle))<.32
 }
 if(now-lastGraph>62){meters();lastGraph=now}
}
// Relay discovery: ?relay=https://host:port, or the page's own origin when the relay serves it.
async function startLive(){
 const param=new URLSearchParams(location.search).get('relay')
 let base=''
 if(param){
   try{const u=new URL(param);if(u.protocol!=='https:'&&u.protocol!=='http:')return;base=u.origin}catch{return}
 }
 try{
   const r=await fetch(base+'/ozvena/status',{cache:'no-store'})
   if(!r.ok||!(await r.json()).ozvena)return
 }catch{return}
 live.store=Live.fresh()
 Live.connect(base,m=>{
   const touched=Live.ingest(live.store,m,Date.now())
   if(!live.key)live.key=live.store.order[0]
   if(touched.includes(live.key))feedLive()
   sync()
 },st=>{live.state=st;sync()})
 sync()
}
sync();resize();frameId=requestAnimationFrame(animate)
if(location.protocol!=='file:')startLive()
