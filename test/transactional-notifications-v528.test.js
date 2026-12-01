'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const mail=require('../lib/transactional-email');
const server=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const front=fs.readFileSync(path.join(__dirname,'..','public/app.js'),'utf8');
test('cPanel payment confirmation email accurately means paid, not active',()=>{
 const result=mail.renderMail('cpanel_payment_confirmed',{name:'Test User',usd_cents:4500,invoice_reference:'HNCP-TEST',desired_name:'sample.org',plan_name:'Bulletproof cPanel + Extra IP'});
 assert.match(result.subject,/payment confirmed/i);
 assert.match(result.text,/pending activation/i);
 assert.match(result.text,/\$45\.00 USD/);
 assert.match(result.text,/HNCP-TEST/);
 assert.doesNotMatch(result.text,/account is active/i);
});
test('delivery email exposes login URL and username but not temporary password',()=>{
 const mailData=mail.renderMail('cpanel_delivered',{name:'T',desired_name:'sample.org',invoice_reference:'TEST',cpanel_url:'https://host.example.org:2083',cpanel_username:'cpdemo',temporary_password:'VERYPRIVATESECRET'});
 assert.match(mailData.text,/https:\/\/host.example.org:2083/);
 assert.match(mailData.text,/cpdemo/);
 assert.match(mailData.text,/one-time temporary password/i);
 assert.doesNotMatch(mailData.html,/VERYPRIVATESECRET/);
 assert.doesNotMatch(mailData.text,/VERYPRIVATESECRET/);
});
test('branded message email safely escapes HTML in subject and body',()=>{
 const data=mail.renderMail('admin_message',{name:'<Test>',subject:'Important <hello>',body:'Please view your <account>'});
 assert.match(data.html,/&lt;hello&gt;/);
 assert.match(data.html,/&lt;account&gt;/);
 assert.doesNotMatch(data.html,/Please view your <account>/);
});
test('durable queue preserves notification and customer message without blocking payment',()=>{
 assert.match(server,/CREATE TABLE IF NOT EXISTS outbound_emails/);
 assert.match(server,/UNIQUE/);
 assert.match(server,/Idempotency-Key|idempotencyKey/);
 assert.match(server,/await queueCpanelEventNotification\(c,req\.params\.id,'cpanel_payment_confirmed'/);
 assert.match(server,/notification=wasActive\?'cpanel_access_updated':'cpanel_delivered'/);
 assert.match(server,/await queueCpanelEventNotification\(c,req\.params\.id,notification/);
 assert.match(server,/await c\.query\('COMMIT'\)/);
 assert.match(server,/setInterval\(\(\)=>void flushOutboundEmails/);
});
test('customer messages have in-app route and an opt-in email copy with statuses',()=>{
 assert.match(server,/app\.get\('\/api\/my\/messages'/);
 assert.match(server,/email_queued/);
 assert.match(server,/emails_accepted/);
 assert.match(front,/send_email/);
 assert.match(front,/Email: /);
 assert.match(front,/\['inbox','dashboard'\]/);
});
