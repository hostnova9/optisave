'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const auth=require('../lib/owner-auth');
test('owner config requires both email and valid hash',()=>{
 assert.equal(auth.ownerConfig({}),null);
 assert.throws(()=>auth.ownerConfig({ADMIN_EMAIL:'a@example.com'}));
 assert.throws(()=>auth.ownerConfig({ADMIN_PASSWORD_HASH:'abc'}));
});
test('owner hash works and rejects wrong password',async()=>{
 const h=await auth.makeHash('correct horse battery staple 2026');
 assert.match(h,/^[a-f0-9]{32}:[a-f0-9]{128}$/);
 assert.equal(await auth.verifyHash('correct horse battery staple 2026',h),true);
 assert.equal(await auth.verifyHash('wrong password',h),false);
 assert.equal(await auth.verifyHash('anything','wrong'),false);
});
test('fingerprint rotates with hash/email',async()=>{
 const a=await auth.makeHash('a valid owner password 2026');
 const b=await auth.makeHash('a valid owner password 2026');
 const x=auth.ownerConfig({ADMIN_EMAIL:'TEST@hostnova.world',ADMIN_PASSWORD_HASH:a});
 const y=auth.ownerConfig({ADMIN_EMAIL:'test@hostnova.world',ADMIN_PASSWORD_HASH:b});
 assert.equal(x.email,'test@hostnova.world');
 assert.notEqual(auth.fingerprint(x),auth.fingerprint(y));
});
test('does not accept weak passwords or bad configurations',async()=>{
 await assert.rejects(()=>auth.makeHash('123'),/14/);
 assert.equal(auth.safeOwnerConfig({ADMIN_EMAIL:'bad'}),null);
});
