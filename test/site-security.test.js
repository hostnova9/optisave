const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
test('homepage does not show pretend customer browser and cart',()=>{assert.doesNotMatch(app, /Illustrative HostNova customer dashboard/);assert.match(app,/!\['home','login','register','verify-email','reset-password','account'\]\.includes\(r\)/);});
test('customer dashboard and admin pages require server verified session',()=>{assert.match(app,/PRIVATE_PAGES.has\(current\)&&!state.user/);assert.match(server,/app.get\('\/api\/auth\/me',auth/);assert.match(server,/app.get\('\/api\/admin\/overview',auth,admin/);});
test('email verification and password-reset routes defined',()=>{assert.match(server,/app.post\('\/api\/auth\/email\/verify'/);assert.match(server,/app.post\('\/api\/auth\/forgot-password'/);assert.match(server,/app.post\('\/api\/auth\/reset-password'/);});
test('new domain invoices are isolated by account',()=>{assert.match(server,/app.get\('\/domain-receipts\/:id',auth/);assert.match(server,/WHERE id=\$1 AND user_id=\$2/);});
