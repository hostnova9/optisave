'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const oxa=require('../lib/oxapay');
const order={payment_id:'151811887',reference:'HND-0123456789abcdef0123456789ab',price_cents:313};
const paid={track_id:'151811887',order_id:order.reference,type:'invoice',currency:'USD',amount:3.13,status:'Paid'};
test('OxaPay paid verification matches USD amount, ID, reference, and status exactly',()=>{
 assert.deepEqual(oxa.paymentEvidence(paid,order),{safe:true,reason:'finished'});
 for(const mismatch of [{amount:3.12},{order_id:'OTHER'},{track_id:'wrong'},{currency:'EUR'},{type:'payment_link'}]){
  assert.equal(oxa.paymentEvidence({...paid,...mismatch},order).safe,false);
 }
 assert.deepEqual(oxa.paymentEvidence({...paid,status:'Paying'},order),{safe:false,reason:'confirming'});
 assert.deepEqual(oxa.paymentEvidence({...paid,status:'Expired'},order),{safe:false,reason:'expired'});
});
test('OxaPay webhook signature is HMAC SHA-512 of raw bytes',()=>{
 const previous=process.env.OXAPAY_MERCHANT_API_KEY;process.env.OXAPAY_MERCHANT_API_KEY='test-key';
 try{
  const raw=Buffer.from(JSON.stringify(paid));
  const sig=crypto.createHmac('sha512','test-key').update(raw).digest('hex');
  assert.equal(oxa.checkSignature(raw,sig),true);
  assert.equal(oxa.checkSignature(Buffer.from(JSON.stringify({...paid,amount:5})),sig),false);
  assert.equal(oxa.checkSignature(raw,'invalid'),false);
 }finally{if(previous===undefined)delete process.env.OXAPAY_MERCHANT_API_KEY;else process.env.OXAPAY_MERCHANT_API_KEY=previous;}
});
test('OxaPay accepts provider HTTPS payment links only',()=>{
 for(const url of ['https://pay.oxapay.com/123','https://oxapay.com/pay/1'])assert.equal(oxa.validPaymentUrl(url),true);
 for(const url of ['javascript:alert(1)','http://pay.oxapay.com/123','https://pay.oxapay.com.evil.test/123','https://example.com/invoice',''])assert.equal(oxa.validPaymentUrl(url),false);
});
test('OxaPay invoice API uses 30 minute hosted USD checkout and configured merchant key',async()=>{
 const old=process.env.OXAPAY_MERCHANT_API_KEY,oldFetch=global.fetch;
 process.env.OXAPAY_MERCHANT_API_KEY='unit-test-private-key';
 let captured;
 global.fetch=async(url,args)=>{captured={url,args};return {ok:true,status:200,json:async()=>({status:200,error:{},data:{track_id:'151811887',payment_url:'https://pay.oxapay.com/123',expired_at:1945000000}})};};
 try{
  const result=await oxa.createInvoice({amountUsd:3.13,orderId:order.reference,description:'Test domain',email:'test@example.com',callbackUrl:'https://hostnova.world/api/oxapay/webhook',returnUrl:'https://hostnova.world/#/domains'});
  assert.equal(result.trackId,'151811887');
  assert.equal(captured.url,'https://api.oxapay.com/v1/payment/invoice');
  assert.equal(captured.args.headers.merchant_api_key,'unit-test-private-key');
  const body=JSON.parse(captured.args.body);
  assert.equal(body.amount,3.13);assert.equal(body.currency,'USD');assert.equal(body.lifetime,30);assert.equal(body.under_paid_coverage,0);assert.equal(body.sandbox,false);assert.equal(body.order_id,order.reference);
 }finally{global.fetch=oldFetch;if(old===undefined)delete process.env.OXAPAY_MERCHANT_API_KEY;else process.env.OXAPAY_MERCHANT_API_KEY=old;}
});

test('OxaPay rejects populated provider errors rather than treating any object as success',async()=>{
 const old=process.env.OXAPAY_MERCHANT_API_KEY,oldFetch=global.fetch;
 process.env.OXAPAY_MERCHANT_API_KEY='unit-test-private-key';
 global.fetch=async()=>({ok:true,status:200,json:async()=>({status:200,error:{code:109,message:'amount too low'},data:null})});
 try{
  await assert.rejects(oxa.createInvoice({amountUsd:3.13,orderId:order.reference,callbackUrl:'https://hostnova.world/api/oxapay/webhook',returnUrl:'https://hostnova.world/#/domains'}),/OxaPay did not accept/);
 }finally{global.fetch=oldFetch;if(old===undefined)delete process.env.OXAPAY_MERCHANT_API_KEY;else process.env.OXAPAY_MERCHANT_API_KEY=old;}
});
