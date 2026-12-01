'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dynadot=require('../lib/dynadot');
const nowpay=require('../lib/nowpayments');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const ui=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
test('Dynadot USD balance is read only and parsed in integer cents, including zero',()=>{
 assert.deepEqual(dynadot.parseAccountBalance({BalanceList:[{Currency:'USD',Amount:'0.00'}]}),{currency:'USD',available_cents:0});
 assert.deepEqual(dynadot.parseAccountBalance({BalanceList:[{Currency:'GBP',Amount:'10.00'},{Currency:'USD',Amount:'83.76'}]}),{currency:'USD',available_cents:8376});
 for(const node of [{}, {BalanceList:[{Currency:'USD',Amount:'-1.00'}]}, {BalanceList:[{Currency:'USD',Amount:'abc'}]}])assert.throws(()=>dynadot.parseAccountBalance(node));
});
test('NOWPayments balance is custody only and supports several currencies safely',()=>{
 const r=nowpay.parseMerchantBalance({btc:{amount:'0.1',pendingAmount:'0.02'},usdttrc20:{amount:500}});
 assert.deepEqual(r,[{coin:'BTC',amount:0.1,pending_amount:0.02},{coin:'USDTTRC20',amount:500,pending_amount:0}]);
 assert.deepEqual(nowpay.parseMerchantBalance({btc:{amount:-1},broken:{amount:'NaN'}}),[]);
});
test('admin-only balance and alert-threshold endpoints, no public API secrets',()=>{
 assert.match(server,/app\.get\('\/api\/admin\/provider-balances',auth,admin/);
 assert.match(server,/app\.patch\('\/api\/admin\/provider-balance-settings',auth,admin/);
 assert.match(server,/no-store/);
 assert.match(ui,/providerBalanceSection\(\)/);
 assert.match(ui,/provider-balance-refresh/);
});
test('registration after full verified payment uses prepaid credit and one-shot claim',()=>{
 assert.match(server,/if\(updated\.rows\.length\)\{notifyAdminTelegram\('domain_payment_confirmed'/);
 assert.match(server,/queueAutomaticDomainRegistration\(o\.id\)/);
 assert.match(server,/if\(balance\.available_cents < Number\(o\.supplier_cost_cents\)\)/);
 assert.match(server,/pg_try_advisory_lock/);
 assert.match(server,/registration_attempted_at IS NULL RETURNING/);
 assert.match(server,/if\(process\.env\.ENABLE_DOMAIN_LIVE_REGISTRATION==='true' && dynadot\.enabledToSell\(\)\)/);
 assert.match(server,/getRegisteredDomain\(o\.domain\)/);
});
