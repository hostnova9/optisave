'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

test('direct cPanel payments never auto-settle through NOWPayments',()=>{
 assert.match(server,/async function cpanelPaymentStatus\(reference\)/);
 assert.match(server,/await cpanelPaymentStatus\(r.rows\[0\].invoice_reference\)/);
 assert.doesNotMatch(server,/settleCpanelPayment\(/);
 assert.doesNotMatch(server,/nowpay\.api\('\/payment\/'.*cpanel/i);
 assert.match(server,/cPanel is direct-wallet\/manual-verification only/);
});
test('a customer uploads payment proof, admin verifies, with correction audit',()=>{
 assert.match(server,/app.post\('\/api\/manual-cpanel\/orders\/:id\/payment-sent',auth/);
 assert.match(server,/manual\.validTxHash\(tx\)/);
 assert.match(server,/provider_status='customer_reported_payment'/);
 assert.match(server,/app.post\('\/api\/admin\/manual-cpanel\/orders\/:id\/confirm-direct-payment',auth,admin/);
 assert.match(server,/verified_on_chain!==true/);
 assert.match(server,/invoice_state='paid'/);
 assert.match(server,/tx_hash IS NULL OR tx_hash=\$2/);
 assert.match(server,/CREATE TABLE IF NOT EXISTS manual_cpanel_payment_rejections/);
 assert.match(server,/app.post\('\/api\/admin\/manual-cpanel\/orders\/:id\/reject-payment-proof',auth,admin/);
 assert.match(app,/HostNova cPanel payment/);
 assert.match(app,/Request corrected TX ID/);
});
test('only paid cPanel orders can be fulfilled with encrypted single-reveal credential',()=>{
 assert.match(server,/app.post\('\/api\/admin\/manual-cpanel\/orders\/:id\/deliver',auth,admin/);
 assert.match(server,/manual\.encryptPass\(password,deliveryKey\(\)\)/);
 assert.match(server,/manual\.decryptPass\(r.rows\[0\].secret_ciphertext,deliveryKey\(\)\)/);
 assert.match(server,/secret_ciphertext=NULL,password_claimed_at=now\(\)/);
 assert.match(server,/WHERE id=\$1 AND status IN \('pending','active','waitlist','ready'\)/);
});
