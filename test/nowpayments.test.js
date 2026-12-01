'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {COIN_OPTIONS,findCoin,sorted,checkSignature,isReady}=require('../lib/nowpayments');
test('supported payment choices include named networks',()=>{
  for(const coin of COIN_OPTIONS){assert.equal(findCoin(coin.id).network,coin.network);assert.ok(coin.label);}
  assert.equal(findCoin('not-real'),null);
});
test('NOWPayments signature verification is order independent and rejects forgery',()=>{
  const secret='unit-test-secret';process.env.NOWPAYMENTS_IPN_SECRET=secret;
  const message={payment_status:'finished',payment_id:123,fee:{serviceFee:0,depositFee:1}};
  const signature=crypto.createHmac('sha512',secret).update(JSON.stringify(sorted(message))).digest('hex');
  assert.equal(checkSignature({fee:{depositFee:1,serviceFee:0},payment_id:123,payment_status:'finished'},signature),true);
  assert.equal(checkSignature({...message,payment_status:'waiting'},signature),false);
  assert.equal(checkSignature(message,'malformed'),false);
  delete process.env.NOWPAYMENTS_IPN_SECRET;
  assert.equal(isReady(),false);
});
