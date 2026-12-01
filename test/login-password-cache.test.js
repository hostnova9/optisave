'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),app=fs.readFileSync(path.join(root,'public/app.js'),'utf8'),server=fs.readFileSync(path.join(root,'server.js'),'utf8');
test('login requires credentials before server emails OTP',()=>{
 assert.match(app,/id="password" name="password" type="password"/);
 assert.match(app,/\{email:data\.email,password:data\.password\}/);
 assert.match(server,/await verifyPassword\(password,user\.password_hash\)/);
 assert.match(server,/await sendLoginCode\(user,hash\)/);
});
test('HTML and JS cache versions match the deployed package and have no-store headers',()=>{
 const version=require('../package.json').version;
 for(const file of ['index.html','admin.html']){
   const src=fs.readFileSync(path.join(root,'public',file),'utf8');
   assert.ok(src.includes('app.js?v='+version));
   assert.ok(src.includes('hostnova-build" content="'+version+'"'));
 }
 assert.match(server,/res\.setHeader\('Cache-Control','no-store'\)/);
});
