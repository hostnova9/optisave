'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const dynadot = require('../lib/dynadot');
test('Dynadot dollar prices parse as cents without interpreting different currencies',()=>{
 assert.equal(dynadot.parseMoney('2.50 in USD'),250);
 assert.equal(dynadot.parseMoney('$12.39'),1239);
 assert.equal(dynadot.parseMoney('29.00 in EUR'),null);
 assert.equal(dynadot.parseMoney(''),null);
 assert.equal(dynadot.parseMoney('Premium'),null);
});
test('Search unavailable and unknown never treated as purchasable',()=>{
 assert.deepEqual(dynadot.parseSearch({SearchResults:[]},'example.com').availability,'unknown');
 assert.equal(dynadot.parseSearch({SearchResults:[{DomainName:'example.com',Available:'no',Price:'2.50 in USD'}]},'example.com').availability,'unavailable');
});
test('Contact data must be supplied with registrant identity',()=>{
 const c={name:'A Tester',email:'test@example.org',phonecc:'234',phonenum:'8012345678',address1:'12 Test Lane',city:'Lagos',zip:'100001',country:'NG'};
 assert.equal(dynadot.contactData(c).country,'NG');
 assert.throws(()=>dynadot.contactData({...c,email:'not-an-email'}));
 assert.throws(()=>dynadot.contactData({...c,phonecc:'javascript'}));
});
test('live domain sales disabled by default and in sandbox',()=>{
 const before={...process.env};
 try{process.env.DYNADOT_MODE='sandbox';process.env.DYNADOT_SANDBOX_API_KEY='sandbox-key';process.env.ENABLE_DOMAIN_ORDERS='true';process.env.ENABLE_DOMAIN_LIVE_REGISTRATION='true';
   assert.equal(dynadot.enabledToSell(),false);
   process.env.DYNADOT_MODE='live';delete process.env.DYNADOT_API_KEY;assert.equal(dynadot.enabledToSell(),false);
 } finally{process.env=before;}
});
