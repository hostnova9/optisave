'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const js=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../public/dashboard-v3.1.css'),'utf8');
test('domain checkout provides neutral customer payment directions, not merchant internal funding notices',()=>{
 assert.match(js,/hn-checkout-directions/);
 assert.match(js,/Complete your domain purchase/);
 assert.match(js,/Return to HostNova to check your order and domain registration status/);
 assert.doesNotMatch(js,/Prepaid registrar checkout:/);
 assert.match(css,/\.hn-checkout-directions\{/);
});
test('invoice view does not present Dynadot wallet funding to customers',()=>{
 assert.match(js,/Open your secure payment page/);
 assert.match(js,/Your domain is active only after registration is confirmed/);
 assert.doesNotMatch(js,/Registration will then be attempted through prepaid Dynadot/);
});
test('failed domain invoice creation provides neutral, actionable feedback without removing underlying errors',()=>{
 assert.match(js,/if\(f\.dataset\.form==='domain-purchase'\)/);
 assert.match(js,/hint\.className='hn-domain-checkout-feedback'/);
 assert.match(js,/This payment option cannot process the selected amount/);
 assert.match(js,/We could not start your payment/);
 assert.match(js,/else toast\(err\.message,true\)/); // Other errors retain usual treatment.
 assert.match(css,/\.hn-domain-checkout-feedback\{/);
});
