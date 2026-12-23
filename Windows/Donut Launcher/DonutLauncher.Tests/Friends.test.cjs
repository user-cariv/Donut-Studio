// Run with node --test Friends.test.cjs. Exercise the embedded UI without a live account.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=['../../Shared/Friends.html','../Shared/Friends.html'].map(f=>path.resolve(__dirname,f)).find(f=>fs.existsSync(f));
const html=fs.readFileSync(file,'utf8').replaceAll('\r','');
function fn(name){
 const start=html.indexOf('async function '+name+'(');
 assert.ok(start>=0,name);
 return html.slice(start,html.indexOf('\n}',start)+2)
}
function setup(){
 const requests=[],ui={text:{value:'hello'},emoji:{},messages:{querySelector:()=>null}};
 const env=vm.createContext({
  peer:'A',key:()=>env.peer,channel:()=>({peer:env.peer}),rpc:(action,data)=>new Promise(resolve=>requests.push({action,data,resolve})),
  visible:true,document:{hidden:false,querySelector:()=>false},$:id=>ui[id],state:{me:'self'},drafts:new Map(),replyTo:null,reply(){},
  lastMessages:'[[],[]]',markOpened(){env.opens++},opens:0,resumeCallAudio(){},call:{address:{},session:'first'},report(e){throw e}
 });
 const declarations=html.slice(html.indexOf('let msgSeq='),html.indexOf('async function messages()'));
 vm.runInContext([declarations,fn('messages'),fn('send'),fn('pulse'),fn('syncOutgoingAudio')].join('\n'),env);
 return {env,requests,ui}
}
test('slow chat polls still render while a newer poll is pending',async()=>{
 const {env,requests}=setup();
 const a=env.messages(),b=env.messages();
 requests[0].resolve([]);await a;assert.equal(env.opens,1);
 requests[1].resolve([]);await b;assert.equal(env.opens,2)
});
test('late replies cannot overwrite newer chat results',async()=>{
 const {env,requests}=setup();
 const a=env.messages(),b=env.messages();
 requests[1].resolve([]);await b;requests[0].resolve([]);await a;
 assert.equal(env.opens,1)
});
test('a successful send clears its saved draft after switching chats',async()=>{
 const {env,requests}=setup();const a=env.send('hello');env.drafts.set('A','hello');env.peer='B';
 requests[0].resolve();await a;assert.equal(env.drafts.has('A'),false)
});
test('sending preserves a newer draft',async()=>{
 const {env,requests}=setup();const a=env.send('hello');env.drafts.set('A','keep');env.peer='B';
 requests[0].resolve();await a;assert.equal(env.drafts.get('A'),'keep')
});
test('a slow heartbeat never blocks a new session or duplicates an active pulse',async()=>{
 const {env,requests}=setup();const a=env.pulse();
 env.call={address:{},session:'next'};const b=env.pulse();await env.pulse();
 assert.equal(requests.length,2);assert.equal(requests[1].data.session,'next');
 requests[0].resolve([]);await a;await env.pulse();assert.equal(requests.length,2);
 env.call=null;requests[1].resolve([]);await b
});
test('muted callers transmit only active screen audio and nothing after pause',async()=>{
 const {env}=setup(),sent=[];
 const c=env.call;Object.assign(c,{screen:{},screenAudio:{readyState:'live'},muted:true,stream:{getAudioTracks:()=>[{id:'mic'}]},peers:new Map([['p',{mic:{async replaceTrack(t){sent.push(t)}}}]])});
 env.stopEncoding=()=>{};env.syncEncoder=async()=>{};
 vm.runInContext(html.slice(html.indexOf('function outgoingAudioTrack('),html.indexOf('async function syncOutgoingAudio(')),env);
 await env.syncOutgoingAudio(c);c.paused=true;await env.syncOutgoingAudio(c);
 assert.deepEqual(sent,[c.screenAudio,null])
});
test('pause ignores delayed viewer reports and malformed dimensions',async()=>{
 const {env}=setup(),p={};env.call.screen={};env.call.paused=true;
 vm.runInContext(fn('cameraMessage'),env);
 const report=delivery=>env.cameraMessage(env.call,p,{delivery});
 await report([1920,1080,60]);assert.equal(p.delivery,undefined);
 env.call.paused=false;await report([0,1080,60]);assert.equal(p.delivery,undefined);
 await report([1920,1080,60]);assert.equal(p.delivery.width,1920)
});
test('returning to a direct call stops queued relay audio without interrupting other peers',()=>{
 const {env}=setup();
 Object.assign(env,{clearSlide(){},clearCamSlide(){},clearInterval});
 for(const name of ['scheduleAudio','queueRelayAudio','closeRelay']){
  const start=html.indexOf('function '+name+'(');
  vm.runInContext(html.slice(start,html.indexOf('\n}',start)+2),env)
 }
 const sources=[];
 const ctx={currentTime:10,createBufferSource(){
  const src={start(){},stop(){this.stopped=true},disconnect(){},connect(){}};
  sources.push(src);return src
 }};
 const c={audioCtx:ctx,output:{}},p={relay:{}},other={relay:{}};
 for(const peer of [p,p,other])env.queueRelayAudio(c,peer.relay,{duration:.02});
 sources[0].onended();assert.equal(p.relay.scheduled.size,1);
 env.closeRelay(p);assert.equal(sources[1].stopped,true);assert.equal(sources[2].stopped,undefined);
 assert.equal(p.relay,null)
});
