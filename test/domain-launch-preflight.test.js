'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

test('domain checkout cannot accept new payments while live registrar flag is off',()=>{
 assert.match(server,/function domainCheckoutReady\(\)\{return domainCheckoutEnvironmentReady\(\) && dynadot\.enabledToSell\(\) && domainCheckoutOn;\}/);
 assert.match(server,/if\(enable&&!dynadot\.enabledToSell\(\)\)/);
});
test('new invoice requires live provider balance to cover wholesale cost before payment creation',()=>{
 const endpoint=server.substring(server.indexOf("app.post('/api/domain-orders',"),server.indexOf('// Global advisory mutex'));
 assert.match(endpoint,/await dynadot\.accountBalance\(\)/);
 assert.ok(endpoint.indexOf('registrarCredit.available_cents < quote.cost_cents') < endpoint.indexOf("nowpay.api('/payment'"));
});
test('diagnostics are owner-only and read-only',()=>{
 const route=server.substring(server.indexOf("app.get('/api/admin/domain-setup/preflight'"),server.indexOf("app.get('/api/admin/dynadot/diagnostics'"));
 assert.match(route,/auth,admin,balanceLimiter/);
 assert.match(route,/await dynadot\.accountBalance\(\)/);
 assert.doesNotMatch(route,/\.register\(|nowpay\.api\('\/payment'/);
 assert.doesNotMatch(route,/\.send\(|createInvoice/);
});
test('Admin Domains shows specific setup checklist and runs preflight on demand',()=>{
 assert.match(app,/function domainSetupChecklist\(\)/);
 assert.match(app,/main=domainSetupChecklist\(\)\+providerBalanceSection\(\)/);
 assert.match(app,/action==='domain-preflight'/);
 assert.match(app,/api\('\/admin\/domain-setup\/preflight'\)/);
});
