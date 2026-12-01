const test = require('node:test');
const assert = require('node:assert/strict');
const {validDomain, emailOkay, makeUsername, koboPrice} = require('../lib/core');
test('accepts common customer-owned domains', () => {
  assert.equal(validDomain('example.com'),true);
  assert.equal(validDomain('my-school.com.ng'),true);
  assert.equal(validDomain('Example.NG'),true);
});
test('rejects domains with protocols, paths, injection or malformed labels', () => {
  for (const value of ['https://example.com','example.com/foo','x..com','-abc.com','abc.c','localhost','a.example.com;delete','foo_.com']) assert.equal(validDomain(value),false,value);
});
test('account usernames are alphanumeric, deterministic and distinct',()=>{
  const a=makeUsername('h-e-l-lo.com','a12');
  assert.match(a,/^[a-z][a-z0-9]{1,15}$/);
  assert.equal(a,makeUsername('h-e-l-lo.com','a12'));
  assert.notEqual(a,makeUsername('h-e-l-lo.com','a13'));
});
test('validated billing amounts',()=>{
  assert.equal(koboPrice(500000,5000000,'monthly'),500000);
  assert.equal(koboPrice(500000,5000000,'yearly'),5000000);
  assert.throws(()=>koboPrice(100,200,'never'));
  assert.equal(emailOkay('user@example.com'),true);
});
