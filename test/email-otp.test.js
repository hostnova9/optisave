'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {generate,digest,check,configured}=require('../lib/email-otp');
const secret='this-test-signing-secret-is-long-enough-12345';

test('email OTP generates six numeric digits and validates HMAC hash',()=>{
 const code=generate();assert.match(code,/^\d{6}$/);
 const h=digest(code,'user-id-1',secret);
 assert.match(h,/^[a-f0-9]{64}$/);assert.equal(check(code,'user-id-1',h,secret),true);
 assert.equal(check(code,'user-id-2',h,secret),false);
 assert.equal(check(code==='000000'?'000001':'000000','user-id-1',h,secret),false);
 assert.equal(check(code,'user-id-1','corrupt',secret),false);
});
test('OTP cannot be enabled until provider and secret are ready',()=>{
 assert.equal(configured({EMAIL_OTP_ENABLED:'true',RESEND_API_KEY:'a',EMAIL_FROM:'HostNova <verify@example.com>',EMAIL_OTP_SIGNING_KEY:secret}),true);
 assert.equal(configured({EMAIL_OTP_ENABLED:'true',RESEND_API_KEY:'',EMAIL_FROM:'x',EMAIL_OTP_SIGNING_KEY:secret}),false);
 assert.equal(configured({EMAIL_OTP_ENABLED:'false',RESEND_API_KEY:'a',EMAIL_FROM:'x',EMAIL_OTP_SIGNING_KEY:secret}),false);
});
