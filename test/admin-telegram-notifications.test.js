'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const admin=require('../lib/admin-telegram');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const client=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
const env={MANUAL_CPANEL_TELEGRAM_BOT_TOKEN:'123:ABC',MANUAL_CPANEL_TELEGRAM_CHAT_ID:'123456789'};
test('Admin alerts reuse existing cPanel Telegram credentials and can be disabled',()=>{
  assert.equal(admin.isConfigured(env),true);
  assert.equal(admin.enabledFor('support_new',env),true);
  assert.equal(admin.enabledFor('domain_payment_confirmed',env),true);
  assert.equal(admin.enabledFor('support_reply',{...env,HOSTNOVA_TELEGRAM_SUPPORT:'false'}),false);
  assert.equal(admin.enabledFor('customer_verified',{...env,HOSTNOVA_TELEGRAM_ACCOUNTS:'false'}),false);
  assert.equal(admin.enabledFor('support_new',{...env,HOSTNOVA_ADMIN_TELEGRAM_ALERTS:'false'}),false);
  assert.equal(admin.isConfigured({}),false);
  assert.equal(admin.enabledFor('support_new',{}),false);
});
test('support alerts do not leak message bodies, tokens, passwords, wallet addresses or tx hashes',()=>{
  const secret='top_secret_do_not_print';
  const message=admin.buildMessage('support_new',{ref:'ab-12',subject:'Unable to login',customer:'Sample',body:secret,temporary_password:secret,txid:secret,token:secret});
  assert.match(message,/SUPPORT/);
  assert.doesNotMatch(message,/top_secret_do_not_print/);
  assert.match(message,/Admin:/);
  assert.match(admin.buildMessage('domain_invoice',{domain:'example.com',usdCents:4500}),/UNPAID/);
  assert.match(admin.buildMessage('domain_payment_confirmed',{domain:'example.com',usdCents:4500}),/NOT registered/);
  assert.equal(admin.buildMessage('test',{}).includes('No customer order'),true);
  assert.throws(()=>admin.buildMessage('other'),/Unknown/);
});
test('telegram transport posts to correct chat and test does not trigger a real event',async()=>{
  let received;
  const sent=await admin.sendEvent('test',{}, {env,fetchImpl:async(url,init)=>{
    received={url,body:JSON.parse(init.body)};return {ok:true,json:async()=>({ok:true})};
  }});
  assert.equal(sent.ok,true);
  assert.match(received.url,/sendMessage/);
  assert.equal(received.body.chat_id,env.MANUAL_CPANEL_TELEGRAM_CHAT_ID);
  assert.match(received.body.text,/TEST/);
  const skipped=await admin.sendEvent('support_new',{}, {env:{}});
  assert.equal(skipped.code,'DISABLED_OR_UNCONFIGURED');
});
test('Telegram activity notifications are wired only after successful customer events',()=>{
  for(const pattern of [
    /notifyAdminTelegram\('support_new'/,
    /notifyAdminTelegram\('support_reply'/,
    /notifyAdminTelegram\('domain_enquiry'/,
    /notifyAdminTelegram\('domain_invoice'/,
    /notifyAdminTelegram\('domain_payment_confirmed'/,
    /notifyAdminTelegram\('domain_registered'/,
    /notifyAdminTelegram\('customer_verified'/,
    /notifyAdminTelegram\('domain_registration_review'/
  ]) assert.match(server,pattern);
  assert.match(server,/app\.post\('\/api\/admin\/test-activity-telegram',auth,ownerOnly,telegramTestLimiter/);
  assert.match(client,/admin-test-activity-telegram/);
  assert.match(server,/telegram_admin:adminTelegram\.status\(\)/);
});
