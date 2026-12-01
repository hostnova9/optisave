'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const js=fs.readFileSync(path.join(root,'public/app.js'),'utf8').split('\ninit();')[0];
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
function context(){
 const saved=new Map();
 const localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
 const location={protocol:'https:',pathname:'/',hash:'#/dashboard',replace:()=>{}};
 const document={hidden:false,querySelector:()=>null};
 const c=vm.createContext({location,document,localStorage,window:{location,__HOSTNOVA_PREVIEW__:false},console,
   setTimeout:()=>1,clearTimeout:()=>{},fetch:async()=>({ok:true,json:async()=>({})})});
 vm.runInContext(js,c);
 vm.runInContext("state.cfg={plans:defaults};state.user={id:'customer-123',role:'customer',email_verified_at:'2026-10-25'}",c);
 return {c,saved};
}
const order={id:'47a6f402-e555-4fab-958f-947aa3d3e135',desired_name:'customer-site.com',invoice_reference:'HNC-0123456789abcdef0123456789ab',
 plan_id:'bulletproof-ip',usd_cents:4500,status:'awaiting_payment',invoice_state:'ready',wallet_address:'bc1qexample',pay_currency:'btc',network:'BTC',provider_status:'awaiting_direct_payment'};
test('an unpaid cPanel invoice remains in cart and checkout with original amount and pay action',()=>{
 const {c}=context();c.savedOrder=order;
 vm.runInContext('state.manualOrders=[savedOrder]',c);
 assert.equal(vm.runInContext('pendingCpanelInvoices().length',c),1);
 assert.equal(vm.runInContext('cartCount()',c),1);
 let html=vm.runInContext('cartWidgets()',c);
 assert.match(html,/1 saved cPanel invoice/);
 vm.runInContext('state.cartOpen=true',c);
 html=vm.runInContext('cartWidgets()',c);
 assert.match(html,/HNC-0123456789abcdef0123456789ab/);
 assert.match(html, /\$45\.00 USD/);
 assert.match(html,/data-action="manual-open-invoice"/);
 html=vm.runInContext('cartCheckout()',c);
 assert.match(html,/Saved cPanel invoices/);
 assert.match(html,/same invoice/);
 assert.match(html,/Pay this invoice/);
 assert.doesNotMatch(html,/Your cart is empty/);
});
test('customer-reported cPanel payments leave the unpaid cart but remain pending verification in order history',()=>{
 const {c}=context();c.savedOrder={...order,provider_status:'customer_reported_payment'};
 vm.runInContext('state.manualOrders=[savedOrder]',c);
 assert.equal(vm.runInContext('pendingCpanelInvoices().length',c),0);
 assert.equal(vm.runInContext('cartCount()',c),0);
 assert.equal(vm.runInContext('cpanelSavedInvoicesSection()',c),'');
 assert.match(vm.runInContext('manualCpanelCustomer()',c),/awaiting verification|review pending|Transaction submitted/i);
 assert.match(server,/provider_status='customer_reported_payment'/);
 assert.doesNotMatch(vm.runInContext('cartWidgets()',c),/Saved invoice HNC-0123456789abcdef0123456789ab/);
});
test('paid orders vanish from unpaid cart but remain in server-side order history',()=>{
 const {c}=context();c.savedOrder={...order,status:'pending',invoice_state:'paid'};
 vm.runInContext('state.manualOrders=[savedOrder]',c);
 assert.equal(vm.runInContext('pendingCpanelInvoices().length',c),0);
 assert.equal(vm.runInContext('cartCount()',c),0);
 assert.match(server,/FROM manual_cpanel_orders WHERE user_id=\$1 ORDER BY created_at DESC LIMIT 100/);
});
test('logout does not wipe a customer-specific saved selection; invoice comes from server, not storage',()=>{
 const {c,saved}=context();
 vm.runInContext("state.cart={domains:['sample.com'],hosting:{id:'bulletproof',period:'monthly'}};persistCart();",c);
 assert.ok(saved.has('hn-cart-customer-123'));
 vm.runInContext('state.cart={domains:[],hosting:null};restoreCart()',c);
 assert.equal(vm.runInContext('state.cart.hosting.id',c),'bulletproof');
 assert.equal(vm.runInContext('state.cart.domains[0]',c),'sample.com');
 assert.doesNotMatch(saved.get('hn-cart-customer-123'),/wallet_address|invoice_reference/);
});
test('customer invoice recovery requires ownership; duplicate selection restores saved invoice',()=>{
 assert.match(server,/WHERE user_id=\$1 AND desired_name=\$2 AND plan_id=\$3 AND status='awaiting_payment'/);
 assert.match(server,/reused:true,payment_ready:saved\.invoice_state/);
 assert.match(server,/app\.get\('\/api\/manual-cpanel\/orders',auth/);
 assert.match(server,/app\.post\('\/api\/manual-cpanel\/orders',auth/);
});
