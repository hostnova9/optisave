'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'server.js'),'utf8');
const frontend=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const schema=source.slice(source.indexOf('CREATE TABLE IF NOT EXISTS domain_orders ('),source.indexOf('CREATE TABLE IF NOT EXISTS hostnova_settings ('));
const section=source.slice(source.indexOf("app.post('/api/admin/domain-orders/:id/review-uncertain'"),source.indexOf("app.get('/api/domain-orders',"));
test('manual uncertain payment recovery is restricted to the env-backed owner and is audited',()=>{
 assert.match(section,/auth,ownerOnly,domainOrderLimit/);
 assert.match(section,/domain_checkout_recovery_audit/);
 assert.match(schema,/CREATE TABLE IF NOT EXISTS domain_checkout_recovery_audit/);
 assert.match(section,/BEGIN/);
 assert.match(section,/FOR UPDATE/);
 assert.match(section,/COMMIT/);
 assert.match(section,/ROLLBACK/);
});
test('unconfirmed invoice recovery blocks other states and requires 30-minute expiry',()=>{
 assert.match(section,/confirmed_provider_absence/);
 assert.match(section,/confirmation!==o.reference/);
 for(const name of ['needs_review','creation_uncertain','payment_id','pay_address','pay_amount','registration_attempted_at','expires_at'])assert.ok(section.includes(name),name);
 assert.match(section,/expires_at<=now\(\)/);
 assert.match(section,/status='failed',payment_status='admin_review_no_provider_record'/);
 assert.doesNotMatch(section,/DELETE FROM domain_orders/);
 assert.doesNotMatch(section,/dynadot\.register\(/);
});
test('signed late callbacks on released invoice become visible manual review, not registration',()=>{
 assert.match(source,/x-nowpayments-sig/);
 assert.match(source,/status='late_payment_review',payment_status='late_provider_event_review'/);
 assert.match(source,/status='failed' AND payment_status='admin_review_no_provider_record'/);
 assert.match(source,/notifyAdminTelegram\('domain_payment_review'/);
});
test('missing-payment-identifier receipt is not presented as payable invoice',()=>{
 assert.match(source,/Domain checkout attempt — payment address not created/);
 assert.match(source,/This is NOT a payable invoice/);
});
test('admin must confirm dashboard search, exact reference, and reason to release',()=>{
 assert.match(frontend,/Review uncertain payment invoice/);
 assert.match(frontend,/admin-review-uncertain-domain/);
 assert.match(frontend,/confirmed_provider_absence/);
 assert.match(frontend,/review_note/);
 assert.match(frontend,/No cryptocurrency was sent/);
});
test('ambiguous provider API error is stored as safely classified diagnostic',()=>{
 assert.match(source,/PROVIDER_REQUEST_TIMEOUT/);
 assert.match(source,/PROVIDER_RESPONSE_INCOMPLETE/);
 assert.match(source,/provider_error=\$2/);
});
