'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const marketing=require('../lib/marketing');

test('Bulletproof cPanel and extra IP are the two visible plans with $30 and $45 USD monthly defaults',()=>{
  assert.deepEqual(marketing.PUBLIC_PLANS.map(p=>p.id),['bulletproof','bulletproof-ip']);
  assert.deepEqual(marketing.PUBLIC_PLANS.map(p=>p.price_month_cents),[3000,4500]);
  assert.match(server,/UPDATE plans SET enabled=false WHERE id NOT IN \('bulletproof','bulletproof-ip'\)/);
  assert.match(server,/SELECT id,name,price_month_cents FROM plans WHERE enabled=true AND id IN \('bulletproof','bulletproof-ip'\)/);
  assert.match(client,/Bulletproof Anti-Red cPanel/);
});
test('admin-only banner endpoint restricts click actions and rejects embedded scripts',()=>{
  const sample={...marketing.DEFAULT_BANNERS[0]};
  assert.equal(marketing.validateBanner(sample).head,sample.head);
  assert.throws(()=>marketing.validateBanner({...sample,action:'javascript:alert(1)'}),/supported banner/);
  assert.throws(()=>marketing.validateBanner({...sample,head:'X'.repeat(69)}),/68/);
  assert.deepEqual(marketing.parseBanners('invalid'),marketing.DEFAULT_BANNERS);
  assert.match(server,/app.patch\('\/api\/admin\/banners',auth,admin/);
  assert.match(client,/esc\(b\.head\)/);
});
test('cPanel checkout requires the private env master switch, admin enablement and manual verification',()=>{
  assert.match(server,/ENABLE_DIRECT_CPANEL_PAYMENTS==='true' && cpanelPaymentsOn/);
  assert.match(server,/app.patch\('\/api\/admin\/cpanel-payments',auth,admin/);
  assert.match(server,/Configure and enable at least one direct receiving wallet first/);
  assert.match(server,/verified_on_chain/);
  assert.match(client,/cpanel-payment-toggle/);
});
test('navigation scrolls up on routing and admin tab selection',()=>{
  assert.match(client,/window.addEventListener\('hashchange',async\(\)=>\{window.scrollTo/);
  assert.match(client,/state.adminTab=el.dataset.tab;.*render\(\);requestAnimationFrame/);
  assert.match(client,/pendingScrollSection/);
});
