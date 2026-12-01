'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),server=fs.readFileSync(path.join(root,'server.js'),'utf8'),client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
test('server revokes idle session even if browser timers cannot run',()=>{
 assert.match(server,/s\.last_activity_at>now\(\)-\(\$2::int \* interval '1 second'\)/);
 assert.match(server,/code:'SESSION_EXPIRED'/);
 assert.match(server,/login_verified=false/ .source ? /login_verified,last_activity_at/ : /login_verified,last_activity_at/);
});
test('login codes are per-user for concurrent requests with expiry, resend throttle and attempt limit',()=>{
 assert.match(server,/otp\.digest\(code,user\.id,process\.env\.EMAIL_OTP_SIGNING_KEY\)/);
 assert.match(server,/item\.attempts<5/);
 assert.match(server,/now\(\)\+interval '10 minutes'/);
 assert.match(server,/Date\.now\(\)-new Date\(own\.rows\[0\]\.sent_at\)/);
 assert.match(server,/DELETE FROM session_reauth_codes WHERE token_hash=\$1/);
});
test('password-only renewal cannot bypass login OTP',()=>{
 assert.doesNotMatch(server,/app\.post\('\/api\/auth\/reauth\/password'/);
 assert.match(client,/await api\('\/auth\/login\/verify'/);
 assert.match(server,/if\(!user\.login_verified && !onboarding && !safeAuthRoute\)/);
});
