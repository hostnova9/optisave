'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {cleanSubject,cleanMessage,validSubject,validMessage,validCategory,CATEGORIES} = require('../lib/support');
test('only allowed ticket categories are accepted',()=>{
  for(const category of CATEGORIES) assert.ok(validCategory(category));
  assert.equal(validCategory('admin'),false);
  assert.equal(validCategory('billing; DROP TABLE tickets'),false);
});
test('subject removes excessive whitespace and has bounds',()=>{
  assert.equal(cleanSubject('  Help   with  DNS  '),'Help with DNS');
  assert.ok(validSubject(cleanSubject('Hosting account setup')));
  assert.equal(validSubject(''),false);
  assert.equal(validSubject('a'.repeat(121)),false);
});
test('support messages require useful content and have length limit',()=>{
  assert.equal(cleanMessage('  My domain does not work  '),'My domain does not work');
  assert.equal(validMessage('x'.repeat(9)),false);
  assert.ok(validMessage('x'.repeat(4000)));
  assert.equal(validMessage('x'.repeat(4001)),false);
});
