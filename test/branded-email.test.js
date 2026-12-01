'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {renderEmail,emailLogoAttachment}=require('../lib/email-template');
const otp=require('../lib/email-otp');
test('HostNova verification email includes logo, time limit, safe markup and a plain-text alternative',()=>{
 const msg=renderEmail({name:'<script>alert(1)</script> Doe',code:'012345'});
 assert.equal(msg.subject,'Your HostNova verification code');
 assert.match(msg.html,/cid:hostnova-email-logo/);
 assert.match(msg.html,/>012345</);
 assert.match(msg.html,/10 minutes/);
 assert.doesNotMatch(msg.html,/<script>alert/);
 assert.match(msg.html,/&lt;script&gt;/);
 assert.match(msg.text,/012345/);
 assert.match(msg.text,/Never share/);
});
test('HostNova password reset has purpose-specific branding',()=>{
 const msg=renderEmail({name:'Amina',code:'987654',purpose:'password reset'});
 assert.match(msg.html,/Reset your password/);
 assert.match(msg.html,/987654/);
 assert.match(msg.text,/Your HostNova password reset code/);
 assert.equal(msg.subject,'Your HostNova password reset code');
});
test('Email logo is a valid small PNG CID attachment',()=>{
 const a=emailLogoAttachment();assert.equal(a.content_id,'hostnova-email-logo');
 assert.equal(a.content_type,'image/png');
 const img=Buffer.from(a.content,'base64');
 assert.equal(img.toString('hex',0,8),'89504e470d0a1a0a');
 assert.ok(img.length<100*1024);
});
test('Email sender passes HTML, plain text and inline logo with no external network',async()=>{
 const saved=global.fetch;
 let payload,headers;
 global.fetch=async (url,opts)=>{assert.equal(url,'https://api.resend.com/emails');payload=JSON.parse(opts.body);headers=opts.headers;return {ok:true,json:async()=>({id:'test-message-id'})};};
 try{
  const id=await otp.send({email:'sample@example.com',name:'Jamie',code:'654321',apiKey:'fake-secret-only',from:'HostNova <verify@hostnova.world>'});
  assert.equal(id,'test-message-id');
  assert.equal(payload.subject,'Your HostNova verification code');
  assert.match(payload.html,/654321/);assert.match(payload.text,/654321/);
  assert.equal(payload.attachments[0].content_id,'hostnova-email-logo');
  assert.equal(headers.Authorization,'Bearer fake-secret-only');
 }finally{global.fetch=saved;}
});
test('Invalid preview and send codes are not accepted',()=>{
 assert.throws(()=>renderEmail({code:'not-a-code'}),/six-digit/);
});
