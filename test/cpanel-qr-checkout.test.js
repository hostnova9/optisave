'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {walletQrSvg}=require('../lib/cpanel-payment-qr');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

test('self-hosted SVG QR encodes payment wallet without third-party image service',()=>{
 const svg=walletQrSvg('T'+'A'.repeat(33));
 assert.match(svg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
 assert.match(svg,/viewBox="0 0 \d+ \d+"/);
 assert.match(svg,/<path fill="#101820" d="M/);
 assert.doesNotMatch(svg,/https:\/\/(?!www\.w3\.org)/);
 assert.throws(()=>walletQrSvg('<script>alert(1)</script>'));
});
test('QR endpoint is authenticated and tied to original customer invoice and address',()=>{
 assert.match(server,/app\.get\('\/api\/manual-cpanel\/orders\/:id\/qr\.svg',auth/);
 assert.match(server,/WHERE id=\$1 AND user_id=\$2 AND wallet_address IS NOT NULL/);
 assert.match(server,/walletQrSvg\(r\.rows\[0\]\.wallet_address\)/);
 assert.match(server,/'Cache-Control':'no-store'/);
});
test('generating a payable invoice opens QR popup and the Done button only reports proof',()=>{
 assert.match(client,/if\(out\.payment_ready && created\?\.wallet_address\)\{openCpanelPaymentPopup\(created\)/);
 assert.match(client,/function openCpanelPaymentPopup\(order\)/);
 assert.match(client,/Done — I have paid/);
 assert.match(client,/payment-sent/);
 assert.match(client,/Transaction submitted successfully/);
 assert.match(server,/provider_status='customer_reported_payment'/);
 assert.match(server,/status='pending',invoice_state='paid'/);
 assert.match(server,/status='active'/);
});
