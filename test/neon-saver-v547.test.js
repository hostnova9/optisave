'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(base,'server.js'),'utf8');
const app=fs.readFileSync(path.join(base,'public/app.js'),'utf8');
const render=fs.readFileSync(path.join(base,'render.yaml'),'utf8');
test('Neon Saver defaults on and does not disable payment webhooks',()=>{
 assert.match(server,/process\.env\.HOSTNOVA_NEON_ECO_MODE !== 'false'/);
 assert.match(render,/HOSTNOVA_NEON_ECO_MODE/);
 assert.match(server,/app\.post\('\/api\/oxapay\/webhook'/);
 assert.match(server,/app\.post\('\/api\/crypto\/webhook'/);
 assert.match(server,/app\.post\('\/api\/domain-orders\/:id\/check-payment'/);
});
test('Eco mode batches the backup work into one 30-minute cycle',()=>{
 assert.match(server,/if\(neonEcoMode\)\{[\s\S]*?setInterval\(\(\)=>\{[\s\S]*?sweepDomainPayments\(\)[\s\S]*?flushOutboundEmails\(\)[\s\S]*?30\*60\*1000/);
 assert.match(server,/requestEmailFlush\(\)/);
 assert.match(server,/processed===3/);
 assert.match(server,/outboundWakeRequested=true/);
});
test('Customer polling pauses on hidden pages and is reduced while visible',()=>{
 assert.match(app,/now-state\.lastActivityPing<180000/);
 assert.match(app,/if\(document\.hidden\|\|route\(\)!=='hosting'/);
 assert.match(app,/\},180000\);\n \/\/ Keep paid\/registered/);
});
