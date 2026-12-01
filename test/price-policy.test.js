'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {sellPrice,normalizeMarkup}=require('../lib/price-policy');
test('25 percent domain markup charges customer supplier cost plus markup in cents',()=>{
 assert.equal(sellPrice(1000,25),1250);
 assert.equal(sellPrice(1349,25),1687);
 assert.equal(sellPrice(250,25),313);
});
test('markup input is strict and does not allow accidental float or invalid values',()=>{
 assert.equal(normalizeMarkup('25'),25);
 assert.throws(()=>normalizeMarkup('25.5'));
 assert.throws(()=>normalizeMarkup(-1));
 assert.throws(()=>normalizeMarkup(105));
});
