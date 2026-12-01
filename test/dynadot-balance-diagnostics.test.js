'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const dynadot=require('../lib/dynadot');

// All tests use mocked requests. No real keys, charges, or remote calls.
function withEnv(fn){
 const oldFetch=global.fetch,old={...process.env};
 Object.assign(process.env,{DYNADOT_MODE:'live',DYNADOT_API_KEY:'test-only-private-key',DYNADOT_SECRET_KEY:'test-only-signature-secret'});
 return Promise.resolve().then(fn).finally(()=>{global.fetch=oldFetch;process.env=old;});
}
test('REST v2 account credit rejects 403 without disclosing credentials or calling legacy API3',()=>withEnv(async()=>{
 let url;
 global.fetch=async(u)=>{url=u;return {ok:false,status:403};};
 await assert.rejects(dynadot.accountBalance(),e=>e.name==='DynadotApiError'&&e.httpStatus===403&&e.reason==='ACCESS_RESTRICTED_CHECK_IP'&&!e.message.includes('test-only'));
 assert.equal(url,'https://api.dynadot.com/restful/v2/accounts/info');
}));
test('REST v2 balance calls signed account info endpoint and reports genuine $0.00',()=>withEnv(async()=>{
 global.fetch=async(url,opts)=>{
   assert.equal(url,'https://api.dynadot.com/restful/v2/accounts/info');
   assert.equal(opts.method,'GET');
   assert.equal(opts.headers.Authorization,'Bearer test-only-private-key');
   assert.ok(crypto.randomUUID);assert.match(opts.headers['X-Request-ID'],/^[0-9a-f-]{36}$/);
   const expected=crypto.createHmac('sha256','test-only-signature-secret').update(['test-only-private-key','/restful/v2/accounts/info',opts.headers['X-Request-ID'],''].join('\n')).digest('base64');
   assert.equal(opts.headers['X-Signature'],expected);
   return {ok:true,status:200,json:async()=>({code:200,message:'Success',data:{account_info:{account_balance:'0.00',balance_list:[{currency:'USD',amount:'0.00'}]}}})};
 };
 assert.deepEqual(await dynadot.accountBalance(),{currency:'USD',available_cents:0});
}));
test('REST v2 account balance parser only accepts verifiable USD and keeps cents exact',()=>{
 assert.deepEqual(dynadot.parseRestAccountBalance({balance_list:[{currency:'USD',amount:'76.35'}]}),{currency:'USD',available_cents:7635});
 assert.deepEqual(dynadot.parseRestAccountBalance({account_info:{account_balance:'$0.00'}}),{currency:'USD',available_cents:0});
 assert.deepEqual(dynadot.parseRestAccountBalance({account_balance:'0.00',currency:'USD'}),{currency:'USD',available_cents:0});
 for(const v of [null,{}, {balance_list:[{currency:'EUR',amount:'20.00'}]}, {account_balance:'NaN'}, {account_balance:'-1.00'}, {currency:'EUR',account_balance:'100.00'}])assert.throws(()=>dynadot.parseRestAccountBalance(v));
});
test('REST v2 account balance rejects malformed provider replies and missing secret',()=>withEnv(async()=>{
 global.fetch=async()=>({ok:true,status:200,json:async()=>({code:200,message:'Success',data:{}})});
 await assert.rejects(dynadot.accountBalance(),e=>e.reason==='USD_BALANCE_NOT_RETURNED');
 delete process.env.DYNADOT_SECRET_KEY;
 await assert.rejects(dynadot.accountBalance(),e=>e.reason==='SECRET_KEY_NOT_CONFIGURED');
}));
