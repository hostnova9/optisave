const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {signRest,restContact,enabledToSell}=require('../lib/dynadot');

test('signed REST v2 request uses account secret and exact transmitted payload',()=>{
 const apiKey='test_api_key',apiSecret='test_secret',requestId='11111111-1111-4111-8111-111111111111';
 const p='/restful/v2/domains/example.com/register',body='{"currency":"USD"}';
 const expected=crypto.createHmac('sha256',apiSecret).update([apiKey,p,requestId,body].join('\n')).digest('base64');
 assert.equal(signRest({apiKey,apiSecret,pathAndQuery:p,requestId,body}),expected);
});
test('correct REST contact keys map from HostNova checkout',()=>{
 const c=restContact({name:'Test Person',email:'test@example.com',phonecc:'234',phonenum:'8012345678',address1:'1 Main St',city:'Lagos',zip:'100001',country:'NG'});
 assert.equal(c.phone_number,'8012345678');assert.equal(c.phone_cc,'234');assert.equal(c.email,'test@example.com');
});
test('never permit domain sales without explicitly enabled live key and signed secret',()=>{
 const saved={...process.env};
 try{Object.assign(process.env,{DYNADOT_MODE:'live',DYNADOT_API_KEY:'test',DYNADOT_SECRET_KEY:'',ENABLE_DOMAIN_ORDERS:'true',ENABLE_DOMAIN_LIVE_REGISTRATION:'true'});
 assert.equal(enabledToSell(),false);process.env.DYNADOT_SECRET_KEY='a-secret';assert.equal(enabledToSell(),true);
 }finally{process.env=saved;}
});
test('registrar REST v2 registration uses signed POST and confirms the requested contact; no API3 write',async()=>{
 const api=require('../lib/dynadot');const oldFetch=global.fetch;const oldEnv={...process.env};const calls=[];
 try{
   Object.assign(process.env,{DYNADOT_MODE:'sandbox',DYNADOT_SANDBOX_API_KEY:'sandbox-test-key',DYNADOT_SANDBOX_SECRET_KEY:'sandbox-secret'});
   global.fetch=async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200,json:async()=>({code:200,message:'Success',data:{order_id:123}})};};
   const contact={name:'Test Person',email:'test@example.com',phonecc:'234',phonenum:'8012345678',address1:'1 Main St',city:'Lagos',zip:'100001',country:'NG'};
   const out=await api.register('testdomain.com',contact);
   assert.equal(out.orderId,123);
   assert.match(calls[0].url,/api-sandbox\.dynadot\.com\/restful\/v2\/domains\/testdomain.com\/register/);
   assert.equal(calls[0].opts.method,'POST');
   assert.equal(calls[0].opts.headers.Authorization,'Bearer sandbox-test-key');
   assert.ok(calls[0].opts.headers['X-Signature']);
   const sent=JSON.parse(calls[0].opts.body);
   assert.equal(sent.register_premium,false);assert.equal(sent.domain.duration,1);
   assert.equal(sent.domain.registrant_contact.email,'test@example.com');
   assert.equal(sent.domain.tech_contact.phone_cc,'234');
 }finally{global.fetch=oldFetch;process.env=oldEnv;}
});
