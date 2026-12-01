'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {suggestions,tldOf}=require('../lib/domain-catalog');
const dynadot=require('../lib/dynadot');
test('popular domain TLDs sort first and keep 45 options',()=>{
 const list=suggestions('freshbiz');
 assert.ok(list.length>=40);assert.deepEqual(list.slice(0,3),['freshbiz.com','freshbiz.net','freshbiz.org']);
 assert.equal(tldOf('freshbiz.com.ng',['ng','com.ng']),'com.ng');
});
test('Dynadot per-account TLD prices must be USD and distinguish register/renew',()=>{
 const r=dynadot.parseTldPrices({Currency:'USD',TldPrice:[
 {Tld:'online',Price:{Register:'2.50',Renew:'29.64'},OnSale:'Yes'},
 {Tld:'com',Price:{Register:'10.88',Renew:'10.88'},OnSale:'No'}
 ]});
 assert.deepEqual(r.online,{register_cents:250,renew_cents:2964,promo:true});
 assert.equal(r.com.register_cents,1088);
 assert.deepEqual(dynadot.parseTldPrices({Currency:'EUR',TldPrice:[{Tld:'online',Price:{Register:'2.50',Renew:'20'}}]}),{});
 assert.deepEqual(dynadot.parseTldPrices({Currency:'USD',TldPrice:[{Tld:'store',Price:{Register:'????',Renew:'43'}}]}).store,{register_cents:null,renew_cents:4300,promo:false});
});
