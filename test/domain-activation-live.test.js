'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const dynadot=require('../lib/dynadot');
const {paymentEvidence,isVerifiedRegistrantDomain}=require('../lib/domain-activation');

function fixture(){return {payment_id:'12345',reference:'HND-'+'a'.repeat(28),pay_currency:'usdttrc20',price_cents:3000,pay_amount:'30.01',pay_address:'TEXAMPLEADDRTESTTESTTESTTEST1111111'};}
function settled(o=fixture()) {return {payment_id:o.payment_id,order_id:o.reference,pay_currency:o.pay_currency,price_currency:'usd',price_amount:o.price_cents/100,pay_address:o.pay_address,payment_status:'finished',pay_amount:Number(o.pay_amount),actually_paid:Number(o.pay_amount)};}
test('domain paid receipt only after verified provider amount and invoice match',()=>{
 const o=fixture(),p=settled(o);
 assert.equal(paymentEvidence(p,o).safe,true);
 for(const patch of [{payment_id:'no'},{pay_address:'attacker'},{order_id:'HND-no'},{price_amount:0.01},{pay_currency:'btc'}]){
  assert.equal(paymentEvidence({...p,...patch},o).reason,'invoice_mismatch');
 }
 assert.equal(paymentEvidence({...p,payment_status:'partially_paid'},o).safe,false);
 assert.equal(paymentEvidence({...p,actually_paid:3},o).reason,'underpaid_review');
 assert.equal(paymentEvidence({...p,actually_paid:null},o).reason,'missing_settlement_evidence');
 assert.equal(paymentEvidence({...p,actually_paid:undefined},o).reason,'missing_settlement_evidence');
});
test('Dynadot REST v2 ownership check uses signed GET of /domains/{domain} (not /info)',async()=>{
 const env={...process.env},f=global.fetch,calls=[];
 try{
  process.env.DYNADOT_MODE='sandbox';process.env.DYNADOT_SANDBOX_API_KEY='sandbox-token';process.env.DYNADOT_SANDBOX_SECRET_KEY='sandbox-secret';
  global.fetch=async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({code:200,data:{domain_info:{domain_name:'example.com',expiration_date:1820000000000}}})};};
  const v=await dynadot.getRegisteredDomain('example.com');
  assert.equal(v.registered,true);assert.equal(v.expiration,1820000000000);
  assert.equal(isVerifiedRegistrantDomain(v,'example.com'),true);
  assert.equal(calls.length,1);
  assert.match(calls[0][0],/\/restful\/v2\/domains\/example\.com$/);
  assert.ok(calls[0][1].headers['X-Signature']);
  assert.equal(calls[0][1].opts,undefined);
  assert.equal(await dynadot.verifyRegistration('example.com'),true);
 }finally{global.fetch=f;process.env=env;}
});
test('registrar success only counts when actual domain ownership matches',async()=>{
 const env={...process.env},f=global.fetch;
 try{
  process.env.DYNADOT_MODE='sandbox';process.env.DYNADOT_SANDBOX_API_KEY='sandbox-token';process.env.DYNADOT_SANDBOX_SECRET_KEY='sandbox-secret';
  global.fetch=async()=>({ok:true,json:async()=>({code:200,data:{domain_info:{domain_name:'not-my-domain.com'}}})});
  assert.equal(await dynadot.verifyRegistration('my-domain.com'),false);
 }finally{global.fetch=f;process.env=env;}
});
test('Dynadot register returns the documented expiration_date field',async()=>{
 const env={...process.env},f=global.fetch;
 try{
  process.env.DYNADOT_MODE='sandbox';process.env.DYNADOT_SANDBOX_API_KEY='sandbox-token';process.env.DYNADOT_SANDBOX_SECRET_KEY='sandbox-secret';
  global.fetch=async()=>({ok:true,json:async()=>({code:200,data:{domain_name:'example.com',expiration_date:1820000000000}})});
  const c={name:'Test Buyer',email:'test@example.com',phonecc:'234',phonenum:'8012345678',address1:'123 Test Street',city:'Lagos',zip:'101010',country:'NG'};
  const res=await dynadot.register('example.com',c);
  assert.equal(res.expiration,1820000000000);
 }finally{global.fetch=f;process.env=env;}
});
