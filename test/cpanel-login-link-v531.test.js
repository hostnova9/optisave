 'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {normalizeCpanelLoginUrl:normalize}=require('../lib/cpanel-link');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');

const accepted=[
  ['www.host.example.com','https://www.host.example.com/'],
  ['host.example.com','https://host.example.com/'],
  ['www.host.example.com:2083/login','https://www.host.example.com:2083/login'],
  ['https://host.example.com:2083','https://host.example.com:2083/'],
  ['http://host.example.com:2082','http://host.example.com:2082/'],
  ['HTTP://WWW.HOST.EXAMPLE.COM:2082/CPANEL','http://www.host.example.com:2082/CPANEL'],
  ['  https://host.example.com/cpanel?ref=invoice  ','https://host.example.com/cpanel?ref=invoice'],
  ['192.0.2.10:2083','https://192.0.2.10:2083/']
];
for(const [input,expected] of accepted) test(`cPanel login accepts ${input}`,()=>assert.equal(normalize(input),expected));
for(const input of [
  '', 'www.', 'localhost', 'ftp://host.example.com',
  'javascript:alert(1)', 'data:text/html,script', '//evil.example.com',
  'https:/host.example.com', 'http:host.example.com',
  'https://user:pass@host.example.com', 'http://host.example.com\\@evil.example.com',
  'https://host.example.com/<bad path>', 'www.example.com\nmore',
  'http://', 'a'.repeat(281)
]) test(`cPanel login rejects ${JSON.stringify(input)}`,()=>assert.throws(()=>normalize(input),/./));
test('admin initial delivery and delivered Manage editor allow scheme-free cPanel addresses',()=>{
  assert.equal((app.match(/name="login_url" type="text"/g)||[]).length,1);
  assert.equal((app.match(/type="text" inputmode="url"[^>]*name="login_url"/g)||[]).length,1);
  assert.match(app,/www\.server\.com or http:\/\/server\.com:2082/);
  assert.doesNotMatch(app,/HTTPS cPanel login URL/);
  assert.doesNotMatch(app,/name="login_url" type="url"/);
  assert.match(server,/normalizeCpanelLoginUrl\(req\.body\?\.login_url\)/);
});
test('customer cPanel button uses an absolute allowlisted HTTP(S) link and warns about HTTP',()=>{
  assert.match(app,/function cpanelLoginHref\(value\)/);
  assert.match(app,/href="\$\{esc\(cpanelLoginHref\(o\.cpanel_url\)\)\}"/);
  assert.match(app,/This server uses HTTP without encryption/);
  const helper=app.slice(app.indexOf('function cpanelLoginHref(value){'),app.indexOf('function manualCpanelCustomer(){'));
  const client=new Function(helper+';return cpanelLoginHref;')();
  assert.equal(client('www.host.example.com'),'https://www.host.example.com/');
  assert.equal(client('http://host.example.com:2082/'),'http://host.example.com:2082/');
  assert.equal(client('javascript:alert(1)'),'');
  assert.equal(client('//evil.example.com'),'');
});
test('HostNova CSP does not auto-upgrade explicitly selected HTTP cPanel destinations',()=>{
  assert.match(server,/upgradeInsecureRequests:null/);
});
