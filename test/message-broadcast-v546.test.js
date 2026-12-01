'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const {emailRows,MAX_BROADCAST_EMAILS,QUEUE_BROADCAST_EMAIL_SQL}=require('../lib/message-broadcast');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
test('bulk email queue uses generated UUIDs and uniquely keyed recipients',()=>{
  const recipients=[{id:'11111111-1111-4111-8111-111111111111',name:'A',email:'a@example.test'},
    {id:'22222222-2222-4222-8222-222222222222',name:'B',email:'b@example.test'}];
  let n=0;
  const rows=emailRows(recipients,{messageId:'33333333-3333-4333-8333-333333333333',subject:'Notice',body:'Message',createId:()=>`generated-${++n}`});
  assert.equal(rows.length,2);
  assert.equal(rows[0].id,'generated-1');
  assert.equal(rows[1].recipient_email,'b@example.test');
  assert.equal(rows[1].event_key,'admin_message/33333333-3333-4333-8333-333333333333/22222222-2222-4222-8222-222222222222');
  assert.deepEqual(rows[0].payload,{name:'A',subject:'Notice',body:'Message'});
});
test('bulk queue caps recipients at 500 and generates parameterized SQL without database UUID generation',()=>{
  assert.equal(MAX_BROADCAST_EMAILS,500);
  assert.throws(()=>emailRows(Array.from({length:501},()=>({id:'u',email:'e',name:'n'})),{messageId:'msg',subject:'S',body:'B'}),RangeError);
  assert.match(QUEUE_BROADCAST_EMAIL_SQL,/jsonb_to_recordset\(\$2::jsonb\)/);
  assert.match(QUEUE_BROADCAST_EMAIL_SQL,/ON CONFLICT\(event_key\) DO NOTHING/);
  assert.doesNotMatch(QUEUE_BROADCAST_EMAIL_SQL,/gen_random_uuid\(/);
});
test('broadcast mail issues do not rollback an in-app message and report a safe reference',()=>{
  assert.match(server,/SAVEPOINT hn_message_email_queue/);
  assert.match(server,/ROLLBACK TO SAVEPOINT hn_message_email_queue/);
  assert.match(server,/HostNova broadcast email queue failure/);
  assert.match(server,/email_queue_warning:Boolean\(emailWarning\)/);
  assert.match(server,/emailWarning=.*Email copies could not be queued/);
});
test('Message Centre defaults email off and has separate, consent-aware marketing guidance',()=>{
  assert.doesNotMatch(app,/state\.adminEmailReady\?'checked':''/);
  assert.match(app,/not unsolicited promotions/);
  assert.match(app,/opt-in consent/);
  assert.match(app,/state\.adminBroadcastWarning=out\.email_queue_warning/);
});
