'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const telegram = require('../lib/cpanel-telegram');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

test('cPanel alerts require BOTH a bot token and a chat id',()=>{
  assert.equal(telegram.isConfigured({}),false);
  assert.equal(telegram.isConfigured({MANUAL_CPANEL_TELEGRAM_BOT_TOKEN:'abc'}),false);
  assert.equal(telegram.isConfigured({MANUAL_CPANEL_TELEGRAM_BOT_TOKEN:'a',MANUAL_CPANEL_TELEGRAM_CHAT_ID:'-100123'}),true);
});
test('messages distinguish unverified payment claims from confirmed transactions',()=>{
  const info={invoice_reference:'HNC-123',usd_cents:3000,plan_id:'bulletproof',desired_name:'example.com',pay_currency:'usdttrc20'};
  const claim=telegram.buildMessage('reported',info);
  const paid=telegram.buildMessage('confirmed',info);
  assert.match(claim,/unverified/i);
  assert.match(claim,/NOT proof of settlement/);
  assert.doesNotMatch(paid,/unverified/i);
  assert.match(paid,/VERIFIED/);
  assert.match(claim,/\$30\.00/);
  assert.match(claim,/example\.com/);
});
test('messages cannot include private password or bot token data',()=>{
  const msg=telegram.buildMessage('delivered',{id:'123',temporary_password:'never-print',secret_ciphertext:'never-print',wallet_address:'never-print'});
  assert.doesNotMatch(msg,/never-print/);
  assert.match(msg,/delivered/i);
  assert.equal(telegram.buildMessage('test',{}).includes('no effect on orders'),true);
});
test('Telegram sender handles success, rejection and disabled configuration',async()=>{
  let hit=0, request;
  const env={MANUAL_CPANEL_TELEGRAM_BOT_TOKEN:'123:TEST',MANUAL_CPANEL_TELEGRAM_CHAT_ID:'-1009'};
  const yes=await telegram.sendText('test',{env,fetchImpl:async (url,req)=>{hit++;request={url,req};return {ok:true,json:async()=>({ok:true})};}});
  assert.equal(yes.ok,true);assert.equal(hit,1);
  assert.equal(request.url,'https://api.telegram.org/bot123:TEST/sendMessage');
  assert.equal(JSON.parse(request.req.body).chat_id,'-1009');
  const no=await telegram.sendText('test',{env,fetchImpl:async()=>({ok:false,status:403})});
  assert.deepEqual(no,{ok:false,code:'TELEGRAM_REJECTED'});
  assert.deepEqual(await telegram.sendText('test',{env:{}}),{ok:false,code:'NOT_CONFIGURED'});
});
test('status and test endpoint are owner-only; alerts occur only after successful order events',()=>{
  assert.match(server,/app.post\('\/api\/admin\/manual-cpanel\/test-telegram',auth,admin,telegramTestLimiter/);
  assert.match(server,/telegram:\{configured:cpanelTelegram.isConfigured\(\)\}/);
  assert.match(server,/notifyCpanel\('created'/);
  assert.match(server,/notifyCpanel\('reported'/);
  assert.match(server,/notifyCpanel\('confirmed'/);
  assert.match(server,/notifyCpanel\(notification==='cpanel_access_updated'\?'updated':'delivered'/);
  assert.match(client,/cpanel-telegram-test/);
});
