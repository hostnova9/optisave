'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const source=app.split('\ninit();')[0];
function mockContext(hash='#/dashboard'){
 const hits=[],waiting=new Map();
 const location={protocol:'https:',pathname:'/',hash};
 const doc={hidden:false,body:{classList:{add(){},remove(){}}},querySelector:()=>null,activeElement:null};
 function fetch(url){
   hits.push(url);
   return new Promise((resolve)=>{
     const list=waiting.get(url)||[];
     list.push(()=>resolve({ok:true,json:async()=>({orders:[],domains:[],payments:[],balance_cents:0,topups:[]})}));
     waiting.set(url,list);
   });
 }
 const ctx=vm.createContext({location,window:{location,__HOSTNOVA_PREVIEW__:false},document:doc,fetch,console,
   setTimeout,clearTimeout});
 vm.runInContext(source,ctx);
 return {ctx,hits,waiting,location};
}
test('dashboard loads independent resources concurrently instead of sequentially',async()=>{
 const {ctx,hits,waiting}=mockContext();
 vm.runInContext("state.user={role:'customer',email_verified_at:'2026-10-24',name:'Tester'};render=()=>{state.renderCount=(state.renderCount||0)+1};",ctx);
 const done=vm.runInContext('refreshPage()',ctx);
 await new Promise(resolve=>setImmediate(resolve));
 for(const endpoint of ['/api/orders','/api/wallet','/api/domains/owned','/api/domain-orders']){
   assert.ok(hits.includes(endpoint),'Should start '+endpoint+' without waiting for another endpoint');
 }
 for(const list of waiting.values())for(const done of list)done();
 await done;
 assert.equal(vm.runInContext('state.renderCount',ctx),1);
});
test('simultaneous overlapping GET calls share network request, later calls are fresh',async()=>{
 const {ctx,hits,waiting}=mockContext();
 const one=vm.runInContext("api('/orders')",ctx);
 const two=vm.runInContext("api('/orders')",ctx);
 assert.equal(hits.length,1);
 waiting.get('/api/orders')[0]();
 await Promise.all([one,two]);
 const three=vm.runInContext("api('/orders')",ctx);
 assert.equal(hits.length,2,'A later GET must never reuse a stale or private response');
 waiting.get('/api/orders')[1]();await three;
});
test('navigation paints immediately; delayed response cannot paint an old route',async()=>{
 const {ctx,hits,waiting,location}=mockContext('#/dashboard');
 vm.runInContext("state.user={role:'customer',email_verified_at:'2026-10-24',name:'Tester'};render=()=>{state.renderCount=(state.renderCount||0)+1};",ctx);
 const old=vm.runInContext('refreshPage({navigation:true})',ctx);
 await new Promise(resolve=>setImmediate(resolve));
 location.hash='#/home';
 const next=vm.runInContext('refreshPage({navigation:true})',ctx);
 for(const list of waiting.values())for(const done of list)done();
 await Promise.all([old,next]);
 assert.equal(vm.runInContext('state.renderCount||0',ctx),0,'An obsolete request should not repaint a different page');
 assert.match(app,/if\(await guardRoute\(\)\)return;render\(\);await refreshPage\(\{navigation:true\}\)/);
});
test('server starts public settings in parallel and existing OTP and idle security remain',()=>{
 assert.match(server,/\[plans,banners,supportEmail,markup,acceptedCoins,checkoutEnabled\]=await Promise\.all/);
 assert.match(server,/const INACTIVITY_SECONDS = 60 \* 60/);
 assert.match(server,/await sendLoginCode\(user,hash\)/);
 assert.match(app,/now-state\.lastActivityPing<180000/);
 assert.match(app,/state\.loginOtpPending/);
});
