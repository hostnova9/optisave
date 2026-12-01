'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const js=fs.readFileSync(path.join(root,'public/app.js'),'utf8').split('\ninit();')[0];
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
function sandbox(){
 const store=new Map();
 const localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 const location={protocol:'https:',pathname:'/',hash:'#/dashboard',replace(){}};
 const document={hidden:false,querySelector(){return null}};
 const c=vm.createContext({location,document,localStorage,window:{location,__HOSTNOVA_PREVIEW__:false},console,setTimeout:()=>1,clearTimeout(){},fetch:async()=>({ok:true,json:async()=>({})})});
 vm.runInContext(js,c);
 vm.runInContext("state.cfg={plans:defaults};state.user={id:'c1',role:'customer',email_verified_at:'2026-10-30'};state.cartOpen=true",c);
 return c;
}
test('paid domain invoice never occupies active cart and remains in order record',()=>{
 const c=sandbox();
 c.orders=[{id:'a1',domain:'paid-example.com',status:'registered',payment_status:'finished',price_cents:1400},{id:'a2',domain:'unpaid-example.com',status:'awaiting_payment',payment_status:'waiting',expires_at:new Date(Date.now()+600000).toISOString(),created_at:new Date().toISOString(),payment_id:'120',price_cents:1350,reference:'HND-2'}];
 vm.runInContext('state.domainOrders=orders;state.cart.domains=["paid-example.com","unpaid-example.com"];syncPaidOrInvoicedDomainsFromCart()',c);
 assert.equal(vm.runInContext('state.cart.domains.length',c),0);
 assert.equal(vm.runInContext('pendingDomainInvoices().length',c),1);
 const rendered=vm.runInContext('cartWidgets()',c);
 assert.match(rendered,/unpaid-example.com/);
 assert.doesNotMatch(rendered,/<strong>paid-example\.com/);
 assert.match(rendered,/data-action="domain-check-payment"/);
 assert.match(rendered,/data-action="domain-cancel-invoice"/);
 assert.match(rendered,/data-action="cart-refresh"/);
});
test('customer-submitted cPanel proof leaves unpaid cart but stays under cPanel order record',()=>{
 const c=sandbox();
 c.order={id:'c1',desired_name:'another-example.com',status:'awaiting_payment',invoice_state:'ready',provider_status:'customer_reported_payment',invoice_reference:'HNC-example',usd_cents:3000};
 vm.runInContext('state.manualOrders=[order]',c);
 assert.equal(vm.runInContext('pendingCpanelInvoices().length',c),0);
 assert.equal(vm.runInContext('cartCount()',c),0);
 assert.equal(vm.runInContext('state.manualOrders.length',c),1);
 assert.match(vm.runInContext('manualCpanelCustomer()',c),/awaiting verification|review pending/i);
});
test('expired provider invoice can be hidden only in the cart, retaining history',()=>{
 const c=sandbox();
 c.order={id:'expired1',domain:'old-example.com',status:'awaiting_payment',payment_status:'waiting',expires_at:new Date(Date.now()-1000).toISOString(),created_at:new Date().toISOString(),price_cents:1000,reference:'HND-old'};
 vm.runInContext('state.domainOrders=[order]',c);
 assert.match(vm.runInContext('cartWidgets()',c),/cart-hide-expired-domain-invoice/);
 vm.runInContext('hideCartInvoice("expired1")',c);
 assert.equal(vm.runInContext('pendingDomainInvoices().length',c),0);
 assert.equal(vm.runInContext('state.domainOrders.length',c),1);
});
test('bad merchant configuration reported without incorrectly asserting a successful payment',()=>{
 assert.match(server,/\[401,403\]\.includes\(e\.providerStatus\)/);
 assert.match(server,/status='failed',payment_status='provider_rejected'/);
 assert.match(server,/No payment was created|no payment was created/);
});
