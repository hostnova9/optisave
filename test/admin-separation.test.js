const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
test('standalone /admin is served as distinct page',()=>{assert.match(server,/app\.get\('\/admin'/);assert.equal(fs.existsSync(path.join(__dirname,'../public/admin.html')),true)});
test('owner OTP stays on dedicated admin page and public sign-in redirects only once',()=>{assert.match(app,/if\(adminPortalMode\)\{go\('admin'\);toast\('Welcome back!'\)/);assert.match(app,/window\.location\.replace\('\/admin'\)/);assert.match(app,/function adminGuestHeader\(\)/);assert.match(app,/function adminNav\(\)/)});
test('admin page has no storefront navbar or customer cart',()=>{assert.match(app,/adminPortalMode\?\(adminNav\(\)\+content\)/);assert.match(app,/!\['home','login','register','verify-email','reset-password','account'\]\.includes\(r\)/)});
test('unauthorised visitors are redirected away from /admin',()=>{assert.match(app,/if\(!state\.user\)\{if\(current!=='login'\)\{go\('login'\)/);assert.match(app,/state\.user\.role!=='admin'\)\{window\.location\.replace\('\/#\/dashboard'\)/)});
