'use strict';
const $ = s => document.querySelector(s);
const offlinePreview = location.protocol === 'file:' || window.__HOSTNOVA_PREVIEW__ === true;
// Customer storefront and owner administration are separate PAGES, with one shared sign-in form.
const adminPortalMode = !offlinePreview && /^\/admin\/?$/.test(window.location.pathname);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = cents => '$'+(Number(cents||0)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const date = val => val ? new Date(val).toLocaleDateString('en-NG',{year:'numeric',month:'short',day:'numeric'}) : '—';
// HostNova is operated from Lagos; all recorded events remain UTC in PostgreSQL,
// and the Admin Centre formats them explicitly in Africa/Lagos (WAT, UTC+01:00).
const ADMIN_TIME_ZONE='Africa/Lagos';
const adminTimeFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:ADMIN_TIME_ZONE,year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true});
function adminTimeText(value){
 if(!value)return 'Not recorded';
 const d=new Date(value);
 return Number.isFinite(d.getTime())?adminTimeFormatter.format(d)+' WAT':'Not recorded';
}
function adminEventTime(value,label='Received'){
 if(!value)return `<small class="hn-admin-event-time">${esc(label)}: Not recorded</small>`;
 const d=new Date(value);
 if(!Number.isFinite(d.getTime()))return `<small class="hn-admin-event-time">${esc(label)}: Not recorded</small>`;
 return `<small class="hn-admin-event-time"><b>${esc(label)}:</b> <time datetime="${esc(d.toISOString())}" title="${esc(d.toISOString())} (UTC)">${esc(adminTimeText(d))}</time></small>`;
}
function updateAdminClock(){
 const instant=new Date();
 document.querySelectorAll('[data-hn-admin-clock]').forEach(el=>{el.textContent=adminTimeText(instant);el.dateTime=instant.toISOString();});
}

const pill = status => `<span class="pill ${esc(status)}">${esc(String(status||'unknown').replaceAll('_',' '))}</span>`;
const state = {otpResendAvailableAt:0,otpResendInFlight:false,logoutInProgress:false,adminTab:'overview',preferredCpanelPlan:'bulletproof',pendingScrollSection:null,loginOtpPending:false,pendingLoginEmail:null,reauthTimer:null,lastInteractionAt:null,lastActivityPing:0,activityPingInFlight:false,cfg:null,user:null,orders:[],admin:null,requests:[],payments:[],tickets:[],ticketDetail:null,period:'monthly',returnTo:null,currentPayment:null,checkoutPlan:'growth',orderDomain:'',notice:null,ownedDomains:[],domainSearch:'',domainResults:[],domainLimit:16,domainSort:'popular',domainQuotes:{},domainNotice:'',cart:{domains:[],hosting:null},cartOpen:false,slideIndex:0,cartDomain:'',wallet:null,manualConfig:null,manualOrders:[],manualOrdersLoaded:false,manualAdmin:null,domainOrders:[],adminDomains:[],adminRevenue:null,dynadotTest:null,adminSettings:null,launchReadiness:null,domainPreflight:null,adminUsers:null,selectedCustomer:null,adminMessages:null,adminEmailReady:false,inboxMessages:null,adminUserSearch:'',adminUserPage:1,adminCpanelEditingId:null,adminCpanelFilter:'action',financeSummary:null,adminActivity:null};
const defaults = [
  {id:'bulletproof',name:'Bulletproof cPanel',subtitle:'Anti-red hosting · acceptable use applies',storage:'cPanel hosting',websites:'1 account',price_month_cents:3000,price_year_cents:36000,features:['Individual cPanel account','Manual payment verification']},
  {id:'bulletproof-ip',name:'Bulletproof cPanel + Extra IP',subtitle:'Extra IP subject to availability',storage:'cPanel + extra IP',websites:'1 account',price_month_cents:4500,price_year_cents:54000,features:['Individual cPanel account','Additional IP subject to assignment']}
];
function clearPrivateView(){
  state.user=null;state.orders=[];state.payments=[];state.tickets=[];state.ticketDetail=null;
  state.wallet=null;state.admin=null;state.manualAdmin=null;state.adminCpanelEditingId=null;state.manualOrders=[];state.manualOrdersLoaded=false;
  state.domainOrders=[];state.ownedDomains=[];state.adminDomains=[];state.adminRevenue=null;state.adminUsers=null;state.adminMessages=null;state.inboxMessages=null;state.selectedCustomer=null;state.adminActivity=null;
}
// A session expires only after 60 minutes without foreground interaction.
// Time in a background tab/locked phone counts as inactivity, but we never
// sign out a customer who is actively using HostNova.
const IDLE_LOGOUT_MS=60*60*1000;
function clearIdleTimer(){clearTimeout(state.reauthTimer);state.reauthTimer=null;}
// Ignore stale responses from an earlier auth generation after logging in again.
let authGeneration=0;
function endLoginSession({revoke=false}={}){
  if(state.logoutInProgress)return;
  state.logoutInProgress=true;authGeneration++;
  clearIdleTimer();clearPrivateView();state.loginOtpPending=false;state.pendingLoginEmail=null;
  state.otpResendAvailableAt=0;state.otpResendInFlight=false;
  state.lastInteractionAt=null;state.activityPingInFlight=false;
  // An expired session is already rejected by the server. Never send a
  // fire-and-forget logout for an expired token: it can race a fresh login
  // and accidentally revoke the NEW cookie/session on a slow connection.
  if(!offlinePreview && revoke)fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});
  window.location.replace(adminPortalMode?'/admin#/login':'/#/login');
}
let idleCheckInFlight=false;
async function confirmIdleExpiry(){
  if(!state.user || state.loginOtpPending || idleCheckInFlight || offlinePreview)return;
  if(state.lastInteractionAt && Date.now()-state.lastInteractionAt<IDLE_LOGOUT_MS){resetIdleTimer();return;}
  idleCheckInFlight=true;
  try{
    // Ask the server before revoking a session, so an active second tab or
    // a suspended browser timer cannot accidentally log the user out.
    const me=await api('/auth/me');
    const serverLast=new Date(me.last_activity_at||0).getTime();
    if(me.login_otp_required)throw new Error('Unexpected pending login state');
    if(!Number.isFinite(serverLast)||!serverLast)throw new Error('Missing session activity');
    state.lastInteractionAt=Math.max(state.lastInteractionAt||0,serverLast);
    if(document.hidden)return; // Do not extend the session from a background page.
    if(Date.now()-state.lastInteractionAt>=IDLE_LOGOUT_MS){endLoginSession();return;}
    resetIdleTimer();
  }catch(err){
    if(err.code==='SESSION_EXPIRED' || err.message==='Please sign in again.'){
      endLoginSession();return;
    }
    // Connectivity issues should not forcibly terminate an active session.
    state.reauthTimer=setTimeout(confirmIdleExpiry,15000);
  }finally{idleCheckInFlight=false;}
}
function resetIdleTimer(){
  clearIdleTimer();if(!state.user || state.loginOtpPending || verificationRequired())return;
  const left=IDLE_LOGOUT_MS-(Date.now()-(state.lastInteractionAt||Date.now()));
  state.reauthTimer=setTimeout(confirmIdleExpiry,Math.max(50,left+100));
}
function startIdleTimer(user,lastActivityAt){
  clearIdleTimer();if(!user)return;
  const last=new Date(lastActivityAt||Date.now()).getTime();
  state.lastInteractionAt=Number.isFinite(last)?last:Date.now();
  state.lastActivityPing=0;state.lastTimerResetAt=0;
  resetIdleTimer();
}
function trackRealActivity(){
  if(document.hidden || !state.user || state.loginOtpPending || verificationRequired())return;
  const now=Date.now();
  if(!state.lastInteractionAt || now-state.lastInteractionAt>=IDLE_LOGOUT_MS){
    // When returning from a locked phone or background tab, check the
    // authoritative server deadline BEFORE refreshing the activity clock.
    confirmIdleExpiry();return;
  }
  state.lastInteractionAt=now;
  // Pointermove/scroll can fire dozens of times per second. Keep the idle clock
  // accurate but reschedule the timer at most once every two seconds.
  if(!state.lastTimerResetAt || now-state.lastTimerResetAt>2000){
    state.lastTimerResetAt=now;resetIdleTimer();
  }
  if(state.activityPingInFlight || now-state.lastActivityPing<180000)return;
  state.lastActivityPing=now;state.activityPingInFlight=true;
  api('/auth/activity',{method:'POST',body:'{}'})
    .then(out=>{if(out.last_activity_at){const serverTime=new Date(out.last_activity_at).getTime();
      if(Number.isFinite(serverTime))state.lastInteractionAt=Math.max(state.lastInteractionAt||0,serverTime);}})
    .catch(e=>{if(e.code!=='SESSION_EXPIRED')console.warn('HostNova activity check failed');})
    .finally(()=>{state.activityPingInFlight=false;});
}
// Dedupe simultaneous identical GETs (e.g. login + hashchange requesting
// the dashboard together). Never cache across requests or coalesce writes.
const pendingReads=new Map();
function api(path,options={}){
  const share=!options.method || String(options.method).toUpperCase()==='GET';
  if(share && pendingReads.has(path))return pendingReads.get(path);
  const requestGeneration=authGeneration;
  const authenticatedAtStart=!!state.user && !state.loginOtpPending;
  const promise=(async()=>{
    const r=await fetch('/api'+path,{credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
    const result=await r.json().catch(()=>({error:'Unexpected server response.'}));
    if(!r.ok){const err=new Error(result.error||`Server error ${r.status}`);err.code=result.code;err.status=r.status;
      // Only an error from THIS authenticated session may end this session.
      // Old dashboard fetches must never cancel a new password+OTP flow.
      if(['SESSION_EXPIRED','AUTH_REQUIRED'].includes(err.code) && authenticatedAtStart &&
         requestGeneration===authGeneration && state.user && !state.loginOtpPending && !state.logoutInProgress)
        endLoginSession({revoke:false});
      throw err;}
    return result;
  })();
  if(share){
    pendingReads.set(path,promise);
    const release=()=>{if(pendingReads.get(path)===promise)pendingReads.delete(path);};
    promise.then(release,release);
  }
  return promise;
}
const json = obj => JSON.stringify(obj);
let lastToast=null;
function toast(msg,isError=false){
  // Navigation and network races can fail the same request more than once;
  // one clear notice is enough, not several stacked red banners.
  const signature=(isError?'error:':'info:')+String(msg);
  if(lastToast?.signature===signature && Date.now()-lastToast.at<3000)return;
  lastToast={signature,at:Date.now()};
  const el=document.createElement('div');el.className='toast'+(isError?' error':'');el.textContent=msg;$('#toasts').append(el);
  setTimeout(()=>el.remove(),5300);
}
function go(path){location.hash='#/'+path.replace(/^\/?/,'');window.scrollTo({top:0,left:0,behavior:'instant'});}
function route(){return (location.hash.replace(/^#\/?/,'').split('?')[0]||(adminPortalMode?'admin':'home'));}
const PRIVATE_PAGES=new Set(['dashboard','hosting','checkout','cart-checkout','admin','adminwallet','support','billing','payment','wallet','verify-email','account','inbox']);
const ADMIN_PAGES=new Set(['admin','adminwallet']);
// Email verification is an onboarding gate for customers, not a second login page.
const VERIFY_FIRST_PAGES=new Set(['dashboard','hosting','checkout','cart-checkout','billing','payment','wallet','support','inbox']);
function verificationRequired(user=state.user){return !!(user && user.role!=='admin' && !user.email_verified_at);}

function brand(){return esc(state.cfg?.brand||'HostNova');}
function support(){return esc(state.cfg?.support_email||'support@hostnova.world');}
function packageById(id){return (state.cfg?.plans||defaults).find(p=>p.id===id)||null;}
function nav(){
 const r=route(), signed=!!state.user;
 return `<div class="hn-announcement"><div class="container"><span class="hn-spark">✦</span> Meet HostNova — Your domain stays yours. Your hosting grows with you. <a href="#/home" data-scroll="pricing">Explore plans <span aria-hidden="true">↗</span></a></div></div>
 <header class="site-header"><div class="container topbar">
 <a class="brand" href="#/home" aria-label="HostNova home"><span class="brand-mark">✦</span><span>Host<span class="hn-brand-accent">Nova</span><small>HOSTING</small></span></a>
 <button class="menu-toggle" type="button" data-click="menu" aria-label="Toggle navigation" aria-expanded="false">☰</button>
 <nav class="menu" id="site-menu" aria-label="Main navigation"><a href="#/home" class="${r==='home'?'nav-current':''}">Home</a><a href="${signed?'#/hosting':'#/home'}" ${signed?'':'data-scroll="pricing"'}>Web hosting</a><a href="#/domains">Domains</a><a href="#/home" data-scroll="how">How it works</a><a href="#/home" data-scroll="faq">Help</a><div class="hn-menu-auth">${signed&&state.user.role!=='admin'?'<a href="#/'+(verificationRequired()?'verify-email':'dashboard')+'">'+(verificationRequired()?'Verify email →':'My dashboard →')+'</a>':!signed?'<a href="#/login">Sign in</a><a href="/#/register">Create account →</a>':''}</div></nav>
 <div class="top-actions">${signed && state.cfg?.setup?.email_verification && !state.user.email_verified_at?'<a class="btn btn-ghost btn-sm" href="#/verify-email">Verify email</a>':''}${signed&&state.user.role!=='admin'?'<a class="btn btn-sm" href="#/'+(verificationRequired()?'verify-email':'dashboard')+'">'+(verificationRequired()?'Verify email':'My dashboard')+' <span aria-hidden="true">↗</span></a>':!signed?'<a class="btn btn-ghost btn-sm" href="#/login">Sign in</a><a class="btn btn-sm" href="/#/register">Create account <span aria-hidden="true">↗</span></a>':''}</div>
 </div></header>`;
}

function adminGuestHeader(){
 return `<header class="hn-admin-header"><div class="hn-admin-header-inner"><div class="hn-admin-header-brand"><span class="brand-mark" aria-hidden="true">✦</span><span><strong>HostNova</strong><small>SECURE ADMINISTRATOR ACCESS</small></span></div></div></header>`;
}
function adminNav(){
 return `<header class="hn-admin-header"><div class="hn-admin-header-inner">
  <div class="hn-admin-header-brand"><span class="brand-mark" aria-hidden="true">✦</span><span><strong>HostNova</strong><small>ADMINISTRATION</small></span></div>
  <div class="hn-admin-header-account"><span class="hn-admin-header-clock">Lagos time <time data-hn-admin-clock aria-live="off">${esc(adminTimeText(new Date()))}</time></span><span class="hn-admin-header-user"><strong>${esc(state.user?.name||'Administrator')}</strong><small>${esc(state.user?.email||'')}</small></span><button type="button" class="hn-admin-signout" data-action="logout">Sign out ↗</button></div>
 </div></header>`;
}

function footer(){return `<footer class="footer"><div class="container"><div class="hn-footer-top"><div><a class="brand" href="#/home"><span class="brand-mark">✦</span><span>Host<span class="hn-brand-accent">Nova</span></span></a><p class="hn-footer-copy">A better place for your next big thing. Independent cPanel hosting for domains from any registrar.</p><div class="hn-footer-address">hostnova.world <span class="hn-footer-dot">•</span> Built for creators everywhere</div></div><div class="hn-footer-links"><div><strong>Products</strong><a href="#/home" data-scroll="pricing">Web hosting</a><a href="#/domains">Domain registrations</a><a href="#/home" data-scroll="faq">FAQs</a></div><div><strong>Account</strong><a href="#/login">Sign in</a><a href="/#/register">Create account</a><a href="#/support">Support centre</a></div></div></div><div class="copyright">© ${new Date().getFullYear()} HostNova. Hosting package prices are configurable. Domain purchases require verified payment and registrar confirmation. Domains are registered only after verified payment and successful confirmation from the registrar.</div></div></footer>`;}
function priceCards(){return (state.cfg?.plans||defaults).filter(p=>p.enabled!==false).map(p=>{
 const featured=p.id==='bulletproof';
 return `<article class="price-card ${featured?'featured':''}">${featured?'<div class="featured-badge">POPULAR</div>':''}<div><h3>${esc(p.name)}</h3><p class="plan-describe" style="margin-top:9px">${esc(p.subtitle)}</p></div><div class="price">${fmt(p.price_month_cents)}<small>/month</small></div><p class="plan-describe">${esc(p.storage)} • ${esc(p.websites)}</p><hr/><ul class="plan-points">${(p.features||[]).map(f=>`<li>${esc(f)}</li>`).join('')}<li>Use a domain from any registrar</li></ul><button class="btn ${featured?'':'btn-secondary'}" data-action="choose" data-plan="${esc(p.id)}">Order this cPanel plan →</button></article>`;
 }).join('');}
function home(){return `<main class="hn-main">
<section class="hero luminous-hero hn-hero"><div class="luminous-grid" aria-hidden="true"></div><div class="hn-orbit hn-orbit-one" aria-hidden="true"></div><div class="hn-orbit hn-orbit-two" aria-hidden="true"></div><div class="container hero-inner hn-hero-grid"><div class="hn-hero-content"><span class="eyebrow hn-hero-eyebrow"><span class="tiny-dot"></span> BULLETPROOF ANTI-RED CPANEL · MONTHLY</span><h1>Bulletproof cPanel<br/><span class="gradient-text">Two monthly plans.</span><br/><span class="hn-italic">Your control.</span></h1><p class="lead">Discover our Bulletproof Anti-Red cPanel packages, with or without an additional IP. Choose the package that fits your site; pricing is shown below. Services remain subject to law and our acceptable-use policy.</p><div class="hero-cta"><a class="btn hn-btn-xl" href="#/home" data-scroll="pricing">Explore hosting <span aria-hidden="true">↗</span></a><a class="btn btn-secondary hn-btn-xl" href="/#/register">Create free account <span aria-hidden="true">→</span></a></div><div class="hn-hero-signals"><div><span class="hn-signal-icon">✓</span>Use any existing domain</div><div><span class="hn-signal-icon">✓</span>cPanel on activation</div><div><span class="hn-signal-icon">✓</span>Cryptocurrency checkout</div></div></div>
<div class="hn-hero-art"><div class="hn-art-glow" aria-hidden="true"></div>
 <div class="glow-panel hn-main-window hn-new-hero-panel" style="padding:35px;display:flex;flex-direction:column;justify-content:center;min-height:330px;">
 <span class="eyebrow">DOMAINS · CPANEL · CRYPTO</span><h2 style="font-size:clamp(25px,3vw,39px);margin:18px 0 12px;line-height:1.12">Build with HostNova.</h2>
 <p class="lead" style="font-size:16px;margin:0">Register domains through Dynadot, manage your hosting and pay using supported crypto.</p>
 <div style="margin-top:24px;display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#/domains">Search domains ↗</a><a class="btn btn-secondary" href="/#/register">Get started →</a></div>
 </div></div></div></section>
<div class="container hn-home-ads">${banner()}</div>
<section class="hn-trust"><div class="container hn-trust-inner"><span>ONE PLACE FOR WHAT MATTERS</span><div><b>✳</b> Bring your own domain</div><div><b>⬡</b> cPanel hosting</div><div><b>◈</b> Crypto checkout</div><div><b>✧</b> Customer dashboard</div></div></section>
<section class="section hn-features" id="features"><div class="container"><div class="section-head"><span class="eyebrow">BUILT FOR HOW YOU WORK</span><h2>Hosting without the<br/><span class="gradient-text">unnecessary complexity.</span></h2><p>Your domain, your choice. A more focused way to get online.</p></div><div class="three-col"><article class="feature-card"><span class="hn-feature-glyph">◎</span><span class="hn-feature-num">01 / FLEXIBILITY</span><h3>Keep your existing domain</h3><p>Already purchased a domain elsewhere? Perfect. Connect it without moving your domain registration.</p><a class="hn-text-link" href="#/domains">Explore domain options ↗</a></article><article class="feature-card"><span class="hn-feature-glyph">▣</span><span class="hn-feature-num">02 / CONTROL</span><h3>Everything in cPanel</h3><p>Manage your website files, databases and email tools from a familiar hosting control panel once activated.</p><a class="hn-text-link" href="#/home" data-scroll="pricing">View hosting plans ↗</a></article><article class="feature-card"><span class="hn-feature-glyph">✧</span><span class="hn-feature-num">03 / CLARITY</span><h3>A smarter client portal</h3><p>Track activation, view payment status, access invoices and submit support tickets from one clean dashboard.</p><a class="hn-text-link" href="/#/register">Open an account ↗</a></article></div></div></section>
<section class="section section-alt hn-pricing" id="pricing"><div class="container"><div class="section-head"><span class="eyebrow">STRAIGHTFORWARD HOSTING</span><h2>Two simple plans.<br/><span class="gradient-text">Full cPanel control.</span></h2><p>Pick the package that fits your website. No domain purchase required.</p></div><p class="hn-fixed-cycle">Monthly billing only · admin-controlled prices</p><div class="pricing-grid">${priceCards()}</div><p class="help" style="text-align:center;margin-top:27px">Bulletproof cPanel $30/month; with extra IP $45/month (subject to availability). The administrator can adjust prices. A direct crypto address is shown only after checkout is enabled.</p></div></section>
<section class="section hn-steps" id="how"><div class="container"><div class="section-head"><span class="eyebrow">GET STARTED</span><h2>From idea to online,<br/><span class="gradient-text">in three simple steps.</span></h2></div><div class="steps"><div class="step-card"><span class="step-number">01 — SELECT</span><div class="hn-step-mark">◈</div><h3>Choose your plan</h3><p>Choose one of two monthly Bulletproof cPanel hosting packages.</p></div><div class="step-card"><span class="step-number">02 — CONNECT</span><div class="hn-step-mark">◎</div><h3>Bring your domain</h3><p>Enter the name you already own, even if you bought it from a different registrar.</p></div><div class="step-card"><span class="step-number">03 — LAUNCH</span><div class="hn-step-mark">↗</div><h3>Complete checkout</h3><p>After verified cryptocurrency payment, HostNova prepares your cPanel service and makes account details available in your dashboard.</p></div></div></div></section>
<section class="section hn-cta-section"><div class="container"><div class="cta-banner"><div><span class="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span><h2>Let's make something<br/>remarkable online.</h2><p class="muted">Your domain already has a story. Give it a new home.</p></div><a class="btn hn-btn-xl" href="/#/register">Get started with HostNova ↗</a></div></div></section>
<section class="section section-alt" id="faq"><div class="container"><div class="section-head"><span class="eyebrow">HELPFUL ANSWERS</span><h2>Everything you need to know.</h2><p>The essentials before you set up your hosting.</p></div><div class="faq"><details><summary>Can I use a domain I bought on Namecheap or somewhere else?</summary><p>Yes. You can buy hosting here without buying another domain. Point your existing domain's DNS or nameservers to your assigned hosting server after activation.</p></details><details><summary>Will I have a separate cPanel account?</summary><p>HostNova supplies your cPanel account. Access details appear in your dashboard after payment confirmation and activation.</p></details><details><summary>What cryptocurrencies can I use?</summary><p>We are preparing BTC, LTC, ETH and supported stablecoin networks through a payment gateway. Available options will depend on the payment provider and its live configuration.</p></details><details><summary>Can I buy a new domain here?</summary><p>Domain search uses Dynadot. Live registration will become available after the payment and registrar integrations complete testing.</p></details><details><summary>Is account activation automatic?</summary><p>After your hosting payment is confirmed, your service will show Pending until your cPanel account is activated.</p></details></div></div></section></main>`;}
function countryDropdown(name,selected='',id=''){
 const countries=state.cfg?.countries||[{code:'NG',name:'Nigeria'}];
 const byName=countries.find(c=>c.name===selected);
 const code=(byName?.code||selected||'').toUpperCase();
 return `<select class="input hn-country-select" name="${esc(name)}" ${id?'id="'+esc(id)+'"':''} required><option value="">Choose your country...</option>${countries.map(c=>`<option value="${esc(c.code)}" ${code===c.code?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`;
}
let googlePlacesLoading=null;
async function loadGooglePlaces(){
 const key=state.cfg?.google_places_key;
 if(!key)return false;
 if(!googlePlacesLoading)googlePlacesLoading=new Promise((resolve)=>{
  if(window.google?.maps?.importLibrary){resolve(true);return;}
  const script=document.createElement('script');script.async=true;
  script.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)+'&v=weekly&libraries=places&loading=async';
  script.onload=()=>resolve(!!window.google?.maps?.importLibrary);script.onerror=()=>resolve(false);
  document.head.append(script);
 });
 return googlePlacesLoading;
}
// Google Places may locate an address; it does not establish identity or residence.
async function mountGoogleAddressWidgets(){
 const inputs=[...document.querySelectorAll('[data-hn-google-address]')].filter(el=>!el.dataset.googleMounted);
 if(!inputs.length)return;
 if(!state.cfg?.google_places_key){
  inputs.forEach(i=>{const note=i.closest('.field')?.querySelector('.hn-google-hint');if(note)note.textContent='Enter your complete address. Google suggestions are not yet configured.';});return;
 }
 if(!await loadGooglePlaces())return;
 let PlaceAutocompleteElement;
 try{({PlaceAutocompleteElement}=await google.maps.importLibrary('places'));}catch{return;}
 inputs.forEach(input=>{
  if(!input.isConnected||input.dataset.googleMounted)return;
  const form=input.closest('form'),country=form?.querySelector('[name="'+input.dataset.hnCountry+'"]');
  const placeId=form?.querySelector('[name="'+input.dataset.hnGoogleAddress+'_place_id"]');
  if(!form||!placeId)return;
  const ac=new PlaceAutocompleteElement();
  ac.placeholder='Start typing your street address...';
  ac.style.cssText='display:block;width:100%;min-height:46px';
  if(country?.value)ac.includedRegionCodes=[country.value.toLowerCase()];
  input.dataset.googleMounted='true';input.parentElement.insertBefore(ac,input);
  input.style.display='none';
  const fallback=document.createElement('button');fallback.type='button';fallback.className='hn-manual-address-toggle';
  fallback.textContent='Cannot find your address? Enter it manually';
  input.parentElement.insertBefore(fallback,input);
  fallback.addEventListener('click',()=>{placeId.value='';ac.style.display='none';fallback.style.display='none';input.style.display='block';input.focus();if(note)note.textContent='Manual address will be marked unverified for review.';});
  const note=input.closest('.field')?.querySelector('.hn-google-hint');
  if(note)note.textContent='Choose a Google address suggestion. You can add apartment or unit information after selection.';
  country?.addEventListener('change',()=>{ac.includedRegionCodes=country.value?[country.value.toLowerCase()]:[];placeId.value='';input.value='';});
  ac.addEventListener('gmp-select',async ({placePrediction})=>{
   try{const place=placePrediction.toPlace();await place.fetchFields({fields:['id','formattedAddress','addressComponents']});
    const code=place.addressComponents?.find(x=>x.types?.includes('country'))?.shortText?.toUpperCase();
    if(code && country?.value!==code){if(note)note.textContent='Choose an address in the country selected above.';placeId.value='';return;}
    input.value=String(place.formattedAddress||'').slice(0,250);
    placeId.value=String(place.id||'');
    if(note)note.textContent='✓ Google place selected: '+input.value;
   }catch{if(note)note.textContent='Could not confirm this suggestion. Please select it again.';}
  });
 });
}
const pendingDomainInvoices=()=>state.domainOrders.filter(o=>o.status==='awaiting_payment' && !isInvoicePast24Hours(o) && !isCartInvoiceHidden(o.id));
// Hiding a timed-out invoice affects the shopping cart only; the provider
// transaction and its permanent history are never deleted.
function hiddenCartInvoiceKey(){return 'hn-hidden-domain-invoices-'+String(state.user?.id||'');}
function isCartInvoiceHidden(id){try{return JSON.parse(localStorage.getItem(hiddenCartInvoiceKey())||'[]').includes(id);}catch{return false;}}
function hideCartInvoice(id){try{const key=hiddenCartInvoiceKey(),old=JSON.parse(localStorage.getItem(key)||'[]');localStorage.setItem(key,JSON.stringify([...new Set([...(Array.isArray(old)?old:[]),id])].slice(-80)));}catch{}}
const isInvoicePast24Hours=o=>Date.now()-new Date(o.created_at).getTime()>=24*60*60*1000;
const domainInvoiceTimeRemaining=o=>o.expires_at?Math.max(0,Math.ceil((new Date(o.expires_at).getTime()-Date.now())/1000)):null;
const domainInvoiceExpired=o=>o.status==='expired'||o.status==='cancelled'||['expired','failed','refunded'].includes(o.payment_status)||(domainInvoiceTimeRemaining(o)===0);
function durationText(seconds){const sec=Math.max(0,seconds||0);return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');}
function domainCartInvoices(){return pendingDomainInvoices().map(o=>`<div class="hn-cart-item hn-invoice-cart-item"><div class="hn-cart-item-icon">◎</div><div><strong>${esc(o.domain)} · ${fmt(o.price_cents)}</strong><small>Invoice ${esc(o.reference)} · ${domainInvoiceExpired(o)?'Expired — do not pay':'Awaiting payment'}</small>${!domainInvoiceExpired(o)?`<small class="hn-invoice-countdown" data-invoice-deadline="${esc(o.expires_at||'')}">Pay within ${o.expires_at?durationText(domainInvoiceTimeRemaining(o)):'provider window'} </small><div class="hn-cart-invoice-action"><button class="btn btn-sm" data-action="domain-open-invoice" data-id="${esc(o.id)}">Continue payment</button><button class="btn btn-secondary btn-sm" data-action="domain-check-payment" data-id="${esc(o.id)}">Check payment ↻</button></div>`:'<small>Payment window closed. Do not send funds to the old address. Your invoice remains in Domain Centre history.</small>'}</div><details class="hn-cart-more"><summary aria-label="Invoice options for ${esc(o.domain)}" title="Invoice options">⋮</summary><div class="hn-cart-more-panel">${domainInvoiceExpired(o)?`<button type="button" data-action="cart-hide-expired-domain-invoice" data-id="${esc(o.id)}">Hide expired invoice from cart</button>`:`<button type="button" data-action="domain-cancel-invoice" data-id="${esc(o.id)}">Cancel unpaid invoice</button>`}</div></details></div>`).join('');}
function authPage(mode){
 const registering=mode==='register';
 // All customer sign-ups belong on the PUBLIC site. The standalone /admin
 // page is owner/staff login only, and its route guard intentionally blocks
 // #/register. Use a full public URL so the browser never treats a customer
 // registration click as an admin hash route and silently returns to login.
 // A full navigation also recovers cleanly from older/stale SPA route state.
 const customerRegisterUrl='/#/register';
 const heading=registering?'Create your HostNova account':'Welcome back to HostNova';
 const firstStep=`<div class="field"><label>Full name<input class="input" name="name" minlength="2" maxlength="120" autocomplete="name" required placeholder="Your full name"></label></div>
 <div class="field"><label>Username<input class="input" name="username" minlength="3" maxlength="30" pattern="[a-zA-Z][a-zA-Z0-9._-]{2,29}" required placeholder="Choose a unique username"></label></div>
 <div class="field"><label>Email<input class="input" name="email" type="email" autocomplete="email" maxlength="254" required placeholder="name@example.com"></label></div>
 <div class="field"><label>Phone number<input class="input" name="phone" type="tel" autocomplete="tel" minlength="7" maxlength="22" required placeholder="+234 800 000 0000"></label></div>`;
 const secondStep=`<div class="field"><label>Country${countryDropdown('country','','hnSignupCountry')}</label></div>
 <div class="field"><label>Address<textarea class="input" name="address" data-hn-google-address="1" data-hn-country="country" data-hn-google-address="address" autocomplete="street-address" minlength="5" maxlength="250" required rows="3" placeholder="Street, city and state"></textarea></label><input type="hidden" name="address_place_id"/><p class="help hn-google-hint">Address suggestions load when Google Places is configured.</p></div>`;
 const passwordField=`<div class="field"><label>Password<div class="hn-password-wrap"><input class="input" id="password" name="password" type="password" autocomplete="${registering?'new-password':'current-password'}" ${registering?'minlength="12"':''} required placeholder="Enter password"><button type="button" class="hn-password-toggle" data-action="show-password" data-for="password">Show</button></div></label></div>`;
 const thirdStep=`${passwordField}<div class="field"><label>Confirm password<div class="hn-password-wrap"><input class="input" id="password_confirm" name="password_confirm" type="password" minlength="12" autocomplete="new-password" required placeholder="Confirm password"><button type="button" class="hn-password-toggle" data-action="show-password" data-for="password_confirm">Show</button></div></label><p class="help">Use at least 12 characters. No PIN is required.</p></div>`;
 return `<main class="hn-auth-page"><div class="hn-auth-stars" aria-hidden="true"></div><div class="container hn-auth-grid"><section class="hn-auth-copy"><a href="#/home" class="hn-back-home">← Back to homepage</a><div class="hn-auth-art"><div class="hn-auth-sun">✦</div><div class="hn-auth-ring hn-auth-ring-a"></div><div class="hn-auth-ring hn-auth-ring-b"></div></div><div class="hn-auth-note"><span class="eyebrow">WELCOME TO HOSTNOVA</span><h2>Your online world,<br><span class="gradient-text">made simpler.</span></h2><p>Manage your domains, hosting services and invoices securely.</p></div></section><section class="hn-auth-panel"><div class="hn-auth-panel-inner"><div class="hn-auth-panel-top"><div class="hn-auth-badge">✦ HOSTNOVA ACCOUNT</div><div class="hn-auth-switch"><a href="#/login" class="${!registering?'selected':''}">Sign in</a><a href="${customerRegisterUrl}" class="${registering?'selected':''}" title="Create a customer account on HostNova">Register</a></div></div><h1>${heading}</h1><p class="hn-auth-intro">${registering?'Complete three short steps, confirm your email and enter your dashboard.':'Enter your email or username and password. We will email a fresh code for every login.'}</p>
 ${registering?`<div class="hn-step-indicator" aria-label="Registration progress"><span class="current" data-step-dot="1">1 · Personal</span><span data-step-dot="2">2 · Address</span><span data-step-dot="3">3 · Password</span></div>
 <form class="form hn-auth-form" data-form="register" id="hn-register-form" novalidate><div class="hn-register-feedback" role="alert" aria-live="polite" hidden></div><fieldset class="hn-register-step" data-register-step="1"><legend class="eyebrow">STEP 1 OF 3 · CONTACT DETAILS</legend>${firstStep}</fieldset><fieldset class="hn-register-step" data-register-step="2" hidden><legend class="eyebrow">STEP 2 OF 3 · LOCATION</legend>${secondStep}</fieldset><fieldset class="hn-register-step" data-register-step="3" hidden><legend class="eyebrow">STEP 3 OF 3 · ACCOUNT PASSWORD</legend>${thirdStep}</fieldset><div class="hn-reg-controls"><button class="btn btn-ghost" type="button" data-action="register-back" hidden>← Back</button><button class="btn hn-submit" type="button" data-action="register-next">Continue →</button><button class="btn hn-submit" type="submit" hidden>Confirm email →</button></div></form>`:
 `<form class="form hn-auth-form" data-form="login"><div class="field"><label>Email address or username<input class="input" name="email" autocomplete="username" required placeholder="Email or username"></label></div>${passwordField}<button class="btn hn-submit" type="submit">Sign in & email code →</button></form>`}
 <p class="hn-auth-alt">${registering?'Already have an account? <a href="#/login">Sign in here →</a>':'New to HostNova? <a href="'+customerRegisterUrl+'">Create an account →</a>'}</p>${adminPortalMode&&!registering?'<p class="hn-auth-help">Customer registration opens the public HostNova website. The admin portal is for authorised administrators only.</p>':''}${!registering?'<p class="hn-auth-help">Forgot your password? <a href="#/reset-password">Reset it by email →</a></p>':'<p class="hn-auth-help">The email confirmation code is sent after step three. Once confirmed, you go directly to your dashboard.</p>'}</div></section></div></main>`;
}
function loginOtpPage(){
 const seconds=otpResendRemaining();
 return `<main class="hn-auth-page"><div class="container" style="max-width:620px;padding:45px 18px"><section class="surface hn-security-card"><span class="eyebrow">HOSTNOVA / SECURE LOGIN</span><h1>Verify your login</h1><p>Enter the six-digit email code for <strong>${esc(state.pendingLoginEmail||'your account email')}</strong>. You only need to enter it once to finish signing in.</p><form class="form mt20" data-form="login-otp"><label class="field">Six-digit email code<input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="6" pattern="[0-9]{6}" placeholder="Enter your code" required autofocus></label><button type="submit" class="btn">Verify and open dashboard →</button></form><button type="button" class="btn btn-secondary mt20" data-action="login-otp-resend" ${seconds?'disabled':''}>${seconds?'Resend in '+seconds+'s':'Resend code'}</button><p class="help">One code per sign-in. It expires after ten minutes; resend is available after 60 seconds.</p><button type="button" class="btn btn-ghost mt20" data-action="login-otp-cancel">Cancel and sign in again</button></section></div></main>`;
}
function otpResendRemaining(){return Math.max(0,Math.ceil((state.otpResendAvailableAt-Date.now())/1000));}
function updateOtpResendButton(){
 if(!state.loginOtpPending || state.otpResendInFlight)return;
 const button=document.querySelector('[data-action="login-otp-resend"]');if(!button)return;
 const seconds=otpResendRemaining();button.disabled=seconds>0;
 button.textContent=seconds?'Resend in '+seconds+'s':'Resend code';
}
function signedInAccessPage(mode){
 const creating=mode==='register';
 return `<main class="inner-page"><div class="container" style="max-width:670px;padding:55px 18px"><section class="surface"><span class="eyebrow">HOSTNOVA / YOUR ACCOUNT</span><h1 style="margin:12px 0">You are already signed in.</h1><p>You're currently using <strong>${esc(state.user?.email||'')}</strong>. ${creating?'To register a different account, sign out of this one first. Your existing account and orders will not be deleted.':'For your protection, 1 hour without activity signs you out. Your next login always requires email verification.'}</p><div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:20px"><a class="btn" href="${verificationRequired()?'#/verify-email':'#/dashboard'}">${verificationRequired()?'Verify my email':'Open my dashboard'}</a><button type="button" class="btn btn-secondary" data-action="${creating?'logout-and-register':'logout'}">${creating?'Sign out & register a new account':'Sign out & sign in as someone else'}</button></div>${!state.user?.email_verified_at?'<p class="help mt20">Made a mistake in your email? <a href="#/verify-email">Correct the address in your current account</a> instead of opening another account.</p>':''}</section></div></main>`;
}
function resetPasswordPage(){return `<main class="inner-page"><div class="container" style="max-width:650px;padding:60px 18px"><div class="surface"><span class="hn-kicker">SECURE ACCOUNT RECOVERY</span><h1>Reset your password</h1><p>Enter your HostNova customer account email. We’ll send a six-digit code that expires in 10 minutes.</p><form class="form mt20" data-form="forgot-password"><label class="field"><span>Email address</span><input id="resetEmail" class="input" type="email" name="email" required autocomplete="email" maxlength="254" placeholder="you@example.com"></label><button class="btn" type="submit">Send code →</button></form><p class="help mt20">Already received your code? <button type="button" class="btn btn-ghost btn-sm" data-action="reset-have-code">Enter code</button></p><p class="help">For your security, HostNova does not reveal whether an email address is registered. The owner administrator password is managed separately in private server settings.</p><a href="#/login">← Back to sign in</a></div></div></main>`;}
function passwordResetDialog(email){
 const initialEmail=String(email||'').trim();
 modal('Enter your reset code',`<p>Use the six-digit code sent to your email, then choose and confirm a new password.</p><label class="field"><span>Account email</span><input class="input" name="email" type="email" maxlength="254" autocomplete="email" value="${esc(initialEmail)}" required></label><label class="field"><span>Six-digit reset code</span><input class="input" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required placeholder="123456"></label><label class="field"><span>New password (12+ characters)</span><input class="input" name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><label class="field"><span>Confirm new password</span><input class="input" name="password_confirm" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><p class="help">The code expires after 10 minutes. If it expires, cancel and request another.</p>`,async fd=>{
  const password=String(fd.get('password')||'');
  if(password!==String(fd.get('password_confirm')||''))throw new Error('The new passwords do not match.');
  const out=await api('/auth/reset-password',{method:'POST',body:json({email:String(fd.get('email')||'').trim(),code:String(fd.get('code')||'').trim(),password})});
  toast(out.message);go('login');
 },{submitText:'Save password'});
}
function verifyEmailPage(){if(!state.user)return `<main class="inner-page container"><h1>Sign in required</h1><a href="#/login">Sign in</a></main>`;
 return `<main class="inner-page"><div class="container" style="max-width:700px;padding:38px 18px"><section class="surface"><span class="eyebrow">HOSTNOVA / ACCOUNT SECURITY</span><h1 style="margin:12px 0">Verify your email</h1><p>Your HostNova account is registered as <strong>${esc(state.user.email)}</strong>. Enter the six-digit code we sent you to finish activating your account and open your dashboard.</p>
 ${state.user.email_verified_at?'<div class="notice">This email is verified. You can use HostNova services.</div><a class="btn" href="#/dashboard">My dashboard →</a>':!state.cfg?.setup?.email_verification?'<div class="notice">Email delivery is not configured yet. Please contact support. Your dashboard remains protected until verification is available.</div>':`<form data-form="email-send" class="form"><button class="btn btn-secondary" type="submit">Send / resend a six-digit code</button></form><form data-form="email-verify" class="form mt20"><label class="field">Code received by email<input class="input" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required placeholder="Enter your six-digit code"></label><button class="btn" type="submit">Verify email →</button></form><p class="help">Codes expire after 10 minutes. A new code can be requested after 60 seconds.</p>`}
 ${state.user.auth_source!=='env_owner'?`<details class="mt20 hn-email-correction" style="border-top:1px solid rgba(150,180,220,.18);padding-top:18px"><summary style="cursor:pointer;font-weight:700">I entered the wrong email address — correct it</summary><p class="help">You don't need to create another account. Enter the correct address and your current HostNova password. We'll clear the previous verification code.</p><form class="form mt20" data-form="change-email"><label class="field">Correct email address<input class="input" name="email" type="email" maxlength="254" autocomplete="email" value="${esc(state.user.email)}" required/></label><label class="field">Your HostNova account password<input class="input" name="current_password" type="password" autocomplete="current-password" required/></label><button class="btn btn-secondary" type="submit">Save corrected email</button></form></details>`:''}
 <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-top:22px">${state.user.email_verified_at?'<a class="btn btn-ghost" href="#/dashboard">Go to my dashboard</a>':''}<button class="btn btn-ghost" type="button" data-action="logout-and-register">Sign out and create another account</button></div>
 <p class="help" style="margin-top:12px">Already have another account? Sign out, then use the regular sign-in page.</p></section></div></main>`;
}
function needAuth(next){if(!state.user){state.returnTo=next;go('login');return false;}return true;}
function choosePlan(id){state.preferredCpanelPlan=id;if(!state.user){state.returnTo='hosting';go('login');return;}go('hosting');}
function checkout(){const plan=packageById(state.checkoutPlan);if(!plan)return `<div class="container inner-page"><p>Package not found.</p><a href="#/home">View hosting packages</a></div>`;if(!state.user)return authPage('login');const cost=state.period==='monthly'?plan.price_month_cents:plan.price_year_cents;return `<main class="inner-page"><div class="container"><a href="#/home" class="link">← Browse plans</a><h1 class="page-title" style="margin-top:20px">Set up your hosting.</h1><p class="page-subtitle">You can host a domain from any registrar. Your domain does not need to be transferred to us.</p><div class="checkout-grid"><div class="surface"><h3>Hosting details</h3><div class="divider"></div><form class="form" data-form="order"><div class="field"><label for="planSelect">Hosting package</label><select class="input" id="planSelect" name="plan_id">${(state.cfg?.plans||defaults).map(p=>`<option value="${esc(p.id)}" ${p.id===plan.id?'selected':''}>${esc(p.name)} — ${esc(p.storage)}</option>`).join('')}</select></div><div class="field"><label for="domain">Your existing domain</label><input class="input" id="domain" name="domain" placeholder="mybusiness.com" value="${esc(state.orderDomain)}" type="text" required autocapitalize="off" spellcheck="false"/><p class="help">Enter the domain only, without https:// or www. You'll point it to your hosting after activation.</p></div><div class="field"><label>Billing cycle</label><div class="inline-switch"><label><input type="radio" name="billing_period" value="monthly" ${state.period==='monthly'?'checked':''}/> Monthly</label><label><input type="radio" name="billing_period" value="yearly" ${state.period==='yearly'?'checked':''}/> Yearly</label></div></div><div class="notice">Your domain remains with its current registrar. Prices displayed here are example starting prices and must be reviewed by the hosting administrator.</div><button class="btn" type="submit">Create hosting order →</button></form></div><aside class="checkout-summary"><h3>Order summary</h3><div class="receipt-row"><span>Selected plan</span><strong>${esc(plan.name)}</strong></div><div class="receipt-row"><span>Storage</span><strong>${esc(plan.storage)}</strong></div><div class="receipt-row"><span>Websites</span><strong>${esc(plan.websites)}</strong></div><div class="receipt-row"><span>Domain registration</span><strong>Not included</strong></div><div class="receipt-row"><span>Billing period</span><strong>${esc(state.period)}</strong></div><div class="receipt-row receipt-total"><span>Amount</span><strong>${fmt(cost)}</strong></div><p class="help" style="margin-top:14px">Pay securely in BTC, ETH, LTC, USDT or USDC. Actual coin amount is calculated when you create a payment invoice. No naira or card payment.</p></aside></div></div></main>`;}
const BANNER_SLIDES = [
 {eyebrow:'01 / BULLETPROOF CPANEL',head:'Bulletproof Anti-Red',accent:'cPanel hosting.',body:'Monthly cPanel with optional extra IP. Activation follows payment verification; acceptable-use rules apply.',tag:'MONTHLY CPANEL',art:'▣',action:'go-hosting',button:'View cPanel plans',enabled:true},
 {eyebrow:'02 / EXTRA IP',head:'Extra IP included.',accent:'When you need it.',body:'Choose Bulletproof cPanel with an extra IP. Pricing is admin-controlled and assignment is subject to availability.',tag:'EXTRA IP OPTION',art:'◈',action:'go-hosting',button:'Compare packages',enabled:true},
 {eyebrow:'03 / DOMAINS',head:'Find a domain.',accent:'Make it yours.',body:'Search domains with live Dynadot quotations and keep registration separate from hosting.',tag:'DOMAIN SEARCH',art:'◎',action:'domain-focus',button:'Search domains',enabled:true},
 {eyebrow:'04 / SUPPORT',head:'Everything in one place.',accent:'HostNova.',body:'Follow invoices, hosting activation and support from your client dashboard.',tag:'SUPPORT',art:'✧',action:'go-support',button:'Get support',enabled:true}
];
function visibleBanners(){return (state.cfg?.banners||BANNER_SLIDES).filter(b=>b.enabled!==false);}
function bannerSlide(){const slides=visibleBanners();const b=slides[state.slideIndex%slides.length];if(!b)return '';
 return `<div class="hn-rotate-copy"><span class="hn-rotate-eyebrow"><span class="hn-live-dot"></span>${esc(b.eyebrow)}</span><h2>${esc(b.head)}<br/><em>${esc(b.accent)}</em></h2><p>${esc(b.body)}</p><div class="hn-rotate-footer"><button class="btn" type="button" data-action="${esc(b.action)}">${esc(b.button)} <span>↗</span></button><span class="hn-slide-tag">${esc(b.tag)}</span></div></div><div class="hn-rotate-visual" aria-hidden="true"><div class="hn-visual-orbit hn-visual-orbit-a"></div><div class="hn-visual-orbit hn-visual-orbit-b"></div><span class="hn-visual-shape">${esc(b.art)}</span><span class="hn-visual-card"><i>✦</i> HOSTNOVA<small>BULLETPROOF CPANEL</small></span></div>`;}
function banner(){const slides=visibleBanners();if(!slides.length)return '';state.slideIndex%=slides.length;
 return `<section class="hn-rotator" aria-label="HostNova featured services"><div class="hn-slide-body" id="hn-slide-body">${bannerSlide()}</div><div class="hn-slider-bottom"><span>DISCOVER HOSTNOVA <b>${String(state.slideIndex+1).padStart(2,'0')} / ${String(slides.length).padStart(2,'0')}</b></span><div class="hn-slide-controls"><button type="button" data-action="slide-prev" aria-label="Previous banner">←</button>${slides.map((_,i)=>`<button type="button" class="hn-slide-dot ${i===state.slideIndex?'active':''}" data-action="slide-to" data-slide="${i}" aria-label="Slide ${i+1}" aria-current="${i===state.slideIndex?'true':'false'}"></button>`).join('')}<button type="button" data-action="slide-next" aria-label="Next banner">→</button></div></div></section>`;}
function updateBanner(){const b=$('#hn-slide-body');if(!b||!visibleBanners().length)return;b.innerHTML=bannerSlide();const foot=b.parentElement.querySelector('.hn-slider-bottom>span b');if(foot)foot.textContent=String(state.slideIndex+1).padStart(2,'0')+' / '+String(visibleBanners().length).padStart(2,'0');b.parentElement.querySelectorAll('.hn-slide-dot').forEach((el,i)=>{el.classList.toggle('active',i===state.slideIndex);el.setAttribute('aria-current',i===state.slideIndex?'true':'false');});}
// Reorder domain discovery to show familiar extensions before niche/specialty TLDs.
const DOMAIN_EXTENSIONS = Object.freeze([".com", ".net", ".org", ".com.ng", ".ng", ".co.uk", ".co", ".io", ".ai", ".app", ".dev", ".world", ".site", ".online", ".store", ".xyz", ".uk", ".info", ".biz", ".me", ".us", ".tech", ".shop", ".cloud", ".digital", ".website", ".blog", ".space", ".pro", ".agency", ".services", ".solutions", ".design", ".studio", ".media", ".live", ".today", ".group", ".company", ".email", ".network", ".global", ".fun", ".one", ".art"]);
const POPULAR_TLD_RANK = Object.fromEntries(DOMAIN_EXTENSIONS.map((t,i)=>[t,i]));
function domainExtension(name){return [...DOMAIN_EXTENSIONS].sort((a,b)=>b.length-a.length).find(t=>String(name).toLowerCase().endsWith(t))||'';}
function domainPopularity(name){return POPULAR_TLD_RANK[domainExtension(name)]??999;}

function makeSuggestions(term){const input=String(term||'').trim().toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0].replace(/\.$/,'');const exact=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]{2,})+$/.test(input)?input:null;const ext=exact?domainExtension(input):null;const brand=(ext?input.slice(0,-ext.length):exact?input.split('.')[0]:input).replace(/[^a-z0-9-]/g,'').replace(/^-+|-+$/g,'');if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(brand))return [];return [...new Set([...(exact?[exact]:[]),...DOMAIN_EXTENSIONS.map(t=>brand+t)])];}
// Supplier quotes ONLY. No locally invented domain costs.
function domainEstimatedPrice(domain){return state.domainQuotes[domain]?.price_usd_cents??null;}
function domainPrice(domain){const p=domainEstimatedPrice(domain);return p===null?'Price unavailable':fmt(p);}
function domainPriceEstimate(domain){const p=domainEstimatedPrice(domain);return p===null?'Awaiting live quote':fmt(p)+(state.domainQuotes[domain]?.environment==='sandbox'?' TEST':' est.');}
function domainTotalDisplay(){const missing=state.cart.domains.some(d=>domainEstimatedPrice(d)===null);return missing?(cartDomainEstimate()?fmt(cartDomainEstimate())+' + live quote pending':'Live quote pending'):fmt(cartDomainEstimate());}
function combinedTotalDisplay(){const missing=state.cart.domains.some(d=>domainEstimatedPrice(d)===null);return missing?(cartEstimatedTotal()?fmt(cartEstimatedTotal())+' + live quote pending':'Live quote pending'):fmt(cartEstimatedTotal());}
function domainPriceNote(domain){const q=state.domainQuotes[domain];if(!state.cfg?.setup?.domains)return 'Connect Dynadot for account prices';if(q?.price_usd_cents==null)return 'Dynadot did not return a usable USD quote';const extra=q.renewal_price_usd_cents!=null?' · renews est. '+fmt(q.renewal_price_usd_cents):' · renewal quote needed';return (q.environment==='sandbox'?'Sandbox · ':'')+(q.price_source==='dynadot_tld_reference'?'Standard TLD rate · availability unchecked':'Exact name checked · estimate')+extra;}
function domainStatus(domain){const q=state.domainQuotes[domain];if(!q)return 'Availability not yet checked';if(q.environment==='sandbox')return 'TEST ONLY · '+({available:'Available in sandbox',unavailable:'Unavailable in sandbox',unknown:'Could not confirm'}[q.availability]||'Not confirmed');return q.purchase_available===false&&q.availability==='available'?'Temporarily unavailable for purchase':({available:'Available at last check · not reserved',unavailable:'Currently unavailable',unknown:'Unable to confirm availability'}[q.availability]||'Not confirmed');}
function domainSelectable(domain){const q=state.domainQuotes[domain];return !(q?.environment==='live'&&(q?.availability==='unavailable'||q?.purchase_available===false));}
function cartDomainEstimate(){return state.cart.domains.reduce((sum,d)=>sum+(domainEstimatedPrice(d)||0),0);}
function cartEstimatedTotal(){return cartDomainEstimate()+cartAmount();}
function cartAmount(){const c=state.cart.hosting;if(!c)return 0;const p=packageById(c.id);return p?(c.period==='yearly'?p.price_year_cents:p.price_month_cents):0;}
// cPanel invoices are authoritative database orders, never browser-cart payment claims.
// They remain payable after session expiry, logout, device restart and email OTP login.
function pendingCpanelInvoices(){
 if(!state.user || state.user.role==='admin')return [];
 return (state.manualOrders||[]).filter(o=>o.status==='awaiting_payment' &&
   ['ready','unavailable'].includes(o.invoice_state) &&
   // Customer-reported transfers have left checkout and are awaiting the
   // independent admin verification process. Show them under cPanel orders,
   // NOT as still-unpaid shopping-cart items.
   !['customer_reported_payment','finished','confirmed','confirmed_direct','partially_paid','expired','failed','refunded'].includes(o.provider_status));
}
function cpanelInvoiceNeedsReview(o){return o.provider_status==='customer_reported_payment';}
function cpanelInvoiceAction(o){
 if(o.invoice_state==='ready')return `<button class="btn btn-sm" type="button" data-action="manual-open-invoice" data-id="${esc(o.id)}">${cpanelInvoiceNeedsReview(o)?'View submitted payment →':'Pay this invoice →'}</button>`;
 return `<button class="btn btn-sm" type="button" data-action="manual-issue-payment" data-id="${esc(o.id)}" ${state.manualConfig?.payment_enabled?'':'disabled'}>${state.manualConfig?.payment_enabled?'Generate payment instructions →':'Payment setup paused'}</button>`;
}
function cpanelSavedInvoicesSection(){
 const invoices=pendingCpanelInvoices();if(!invoices.length)return '';
 return `<section class="surface hn-checkout-box hn-saved-cpanel-invoices" id="saved-cpanel-invoices"><div class="hn-checkout-head"><span class="hn-quote-icon">▣</span><div><h3>Saved cPanel invoices (${invoices.length})</h3><p>These orders are saved to your HostNova account. If you were logged out while paying, sign in again and reopen the same invoice. Do not create or pay a second invoice.</p></div></div>${invoices.map(o=>`<div class="hn-saved-invoice"><div><strong>${esc(o.desired_name)}</strong><small>${esc(o.invoice_reference||('HNCP-'+o.id.slice(0,8).toUpperCase()))} · ${esc(o.plan_id)} · Monthly</small><small>${cpanelInvoiceNeedsReview(o)?'Payment reported — awaiting admin verification':o.invoice_state==='ready'?'Unpaid · payment details saved':'Unpaid · payment details need setup'}</small></div><div><b>${fmt(o.usd_cents)}</b>${cpanelInvoiceAction(o)}</div></div>`).join('')}<p class="help">Only the administrator can confirm a crypto transfer. Closing an invoice or an expired login never marks it paid.</p></section>`;
}
function freshCartSelections(){
 const now=Date.now();state.cart.addedAt=state.cart.addedAt||{};
 state.cart.domains=state.cart.domains.filter(d=>{const t=Number(state.cart.addedAt[d])||now;state.cart.addedAt[d]=t;return now-t<86400000;});
 Object.keys(state.cart.addedAt).forEach(k=>{if(!state.cart.domains.includes(k))delete state.cart.addedAt[k];});
 if(state.cart.hosting){state.cart.hostingAddedAt=Number(state.cart.hostingAddedAt)||now;if(now-state.cart.hostingAddedAt>=86400000){state.cart.hosting=null;delete state.cart.hostingAddedAt;}}
}
function cartCount(){freshCartSelections();return state.cart.domains.length+(state.cart.hosting?1:0)+pendingCpanelInvoices().length+pendingDomainInvoices().length;}
function persistCart(){try{freshCartSelections();if(state.user?.id)localStorage.setItem('hn-cart-'+state.user.id,JSON.stringify(state.cart));}catch{}}
function restoreCart(){
 // Save only the selected plan ID and period locally; actual invoices, amounts,
 // wallet addresses, payment status and ownership come from the server on login.
 try{if(!state.user?.id)return;const data=JSON.parse(localStorage.getItem('hn-cart-'+state.user.id)||'null');
  if(data && Array.isArray(data.domains)){
   const h=data.hosting,p=h&&packageById(h.id);
   state.cart={domains:data.domains.filter(d=>validClientDomain(d)).slice(0,15),hosting:p&&['monthly','yearly'].includes(h.period)?{id:p.id,period:h.period}:null,addedAt:data.addedAt||{},hostingAddedAt:data.hostingAddedAt};freshCartSelections();persistCart();
  }
 }catch{}
}
function validClientDomain(d){return typeof d==='string'&&d.length<=253&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(d)&&!d.split('.').some(x=>x.startsWith('-')||x.endsWith('-'));}
function domainSearchCard(){
 const configured=!!state.cfg?.setup?.domains;
 const mode=state.cfg?.setup?.domain_mode||'demo';
 const headline=configured?'Dynadot domain availability & prices':'Explore domain name ideas';
 const explanation=mode==='sandbox'?'SANDBOX ONLY: Test prices and checks are simulations, never actual sale offers.':mode==='live'?'Account-specific standard TLD prices. Click Check & select to confirm each name; premium prices may be different.':'Names are suggestions only. Connect Dynadot to see verified prices.';
 const all=[...state.domainResults].sort((a,b)=>state.domainSort==='az'?a.localeCompare(b):state.domainSort==='price'?((domainEstimatedPrice(a)??Infinity)-(domainEstimatedPrice(b)??Infinity)) || domainPopularity(a)-domainPopularity(b):domainPopularity(a)-domainPopularity(b));
 const visible=all.slice(0,state.domainLimit);
 const checked=all.filter(d=>state.domainQuotes[d]?.availability!=='unknown' && state.domainQuotes[d]).length;
 return `<section class="hn-domain-studio" id="domain-studio"><div class="hn-domain-head"><div><span class="hn-kicker">FIND YOUR NEXT DOMAIN</span><h2>Find the name that fits.</h2><p>Popular extensions appear first. Compare prices, then explore more choices.</p></div><span class="hn-domain-badge">◎ ${mode==='live'?'LIVE LOOKUP':mode==='sandbox'?'TEST MODE':'DOMAIN DISCOVERY'}</span></div><form class="hn-search-form" data-form="domain-search"><span aria-hidden="true" class="hn-search-icon">⌕</span><input aria-label="Search domain names" id="domainSearchInput" name="keyword" placeholder="Try yourbrand or yourbrand.com" value="${esc(state.domainSearch)}" autocomplete="off" required minlength="2"/><button class="btn" type="submit">Search domains <span>→</span></button></form><div class="hn-search-hint"><span>Browse .com · .net · .world · .ng · .ai · .shop and many more</span><span>${esc(explanation)}</span></div>${all.length?`<div class="hn-search-results"><div class="hn-results-heading"><div><h3>${esc(headline)}</h3><p>${esc(state.domainNotice || explanation)}</p></div><span>${all.length} results${configured?' · '+checked+' checked':''}</span></div><div class="hn-list-toolbar"><span>Showing ${visible.length} of ${all.length} names</span><label>Sort by <select id="domain-result-sort" aria-label="Sort domain results"><option value="popular" ${state.domainSort==='popular'?'selected':''}>Popular first</option><option value="price" ${state.domainSort==='price'?'selected':''}>Lowest priced first</option><option value="az" ${state.domainSort==='az'?'selected':''}>A to Z</option></select></label></div><div class="hn-domain-results-grid" role="list">${visible.map(d=>`<div class="hn-domain-hit" role="listitem"><div class="hn-domain-hit-name"><strong>${esc(d)}</strong><small>${esc(domainStatus(d))}</small></div><div class="hn-domain-hit-actions"><span class="hn-domain-price"><b>${esc(domainPrice(d))}</b><small>${esc(domainPriceNote(d))}</small></span><button type="button" class="hn-select-domain" data-action="cart-add-domain" data-domain="${esc(d)}" ${state.cart.domains.includes(d)||!domainSelectable(d)?'disabled':''}>${state.cart.domains.includes(d)?'Selected ✓':!domainSelectable(d)?'Unavailable':domainEstimatedPrice(d)===null?'Enquire +':state.domainQuotes[d]?.availability==='available'?'Select +':'Check & select'}</button></div></div>`).join('')}</div>${visible.length<all.length?`<button type="button" class="hn-more-results" data-action="domain-more">Show ${Math.min(16,all.length-visible.length)} more domains ↓ <span>${all.length-visible.length} remaining</span></button>`:`<div class="hn-list-end">All ${all.length} suggestions displayed.</div>`}<p class="hn-estimate-disclaimer">${esc(explanation)} Only verified live Dynadot quotes can be purchased when checkout is enabled. Premium fees, taxes and renewals may differ.</p></div>`:''}</section>`;
}
function savedDomainsSection(){const linked=[...new Set(state.orders.map(o=>o.domain))];const manual=state.ownedDomains.filter(d=>!linked.includes(d.domain));return `<section class="hn-saved-domains"><div class="hn-section-title"><div><span class="hn-kicker">MY DOMAIN SPACE</span><h3>Domains you already use</h3><p>Save a domain you own elsewhere, or see domains linked to your hosting orders.</p></div><a href="#/domains" class="hn-inline-link">Manage domains →</a></div>${linked.length||manual.length?`<div class="hn-my-domains">${linked.map(d=>`<div class="hn-owned-domain"><span class="hn-domain-round">◎</span><span><strong>${esc(d)}</strong><small>Linked to a hosting order</small></span><span class="hn-domain-label">HOSTING LINKED</span></div>`).join('')}${manual.map(d=>`<div class="hn-owned-domain"><span class="hn-domain-round">↗</span><span><strong>${esc(d.domain)}</strong><small>Added by you · ownership not verified</small></span><button class="hn-remove-saved" aria-label="Remove ${esc(d.domain)}" data-action="remove-owned" data-id="${esc(d.id)}">Remove</button></div>`).join('')}</div>`:`<div class="hn-domain-empty"><span>◎</span><div><strong>No saved domains yet</strong><p>If you already have a domain with another registrar, you can add it below. No transfer is needed.</p></div></div>`}<form class="hn-add-owned" data-form="owned-domain"><label class="sr-only" for="ownedDomainInput">Domain you already own</label><input class="input" id="ownedDomainInput" name="domain" placeholder="Domain you already own, e.g. mysite.com" required/><button class="btn btn-secondary" type="submit">+ Save domain</button></form><p class="help">Saving a domain does not verify ownership, transfer it, or register it with HostNova.</p></section>`;}
function sidebar(section='overview'){
 if(state.user?.role==='admin')return `<aside class="sidebar hn-client-sidebar"><div class="hn-sidebar-label">ADMINISTRATION</div><nav class="sidebar-nav"><a class="side-link ${section==='admin'?'active':''}" href="#/admin"><span>◈</span> Admin overview</a><a class="side-link ${section==='adminwallet'?'active':''}" href="#/adminwallet"><span>＄</span> Admin wallet</a><a class="side-link ${section==='support'?'active':''}" href="#/support"><span>✉</span> Customer enquiries</a><a class="side-link ${section==='account'?'active':''}" href="#/account"><span>⚙</span> Account & security</a><button class="side-link" style="text-align:left;background:transparent;border:0;width:100%" data-action="logout"><span>↗</span> Sign out</button></nav><div class="side-divider"></div><div class="hn-sidebar-tip"><span>✦</span><strong>HostNova Admin Centre</strong><p>Domains, hosting, pricing and support in one secure panel.</p></div><div class="profile-bits"><strong>${esc(state.user?.name)}</strong>${esc(state.user?.email)}</div></aside>`;
 return `<aside class="sidebar hn-client-sidebar"><div class="hn-sidebar-label">MY WORKSPACE</div><nav class="sidebar-nav"><a class="side-link ${section==='overview'?'active':''}" href="#/dashboard"><span>◫</span> Overview</a><a class="side-link ${section==='domains'?'active':''}" href="#/domains"><span>◎</span> Domains</a><a class="side-link ${section==='hosting'?'active':''}" href="#/hosting"><span>▣</span> cPanel hosting</a><a class="side-link ${section==='wallet'?'active':''}" href="#/wallet"><span>◈</span> HostNova Balance</a><a class="side-link ${section==='billing'?'active':''}" href="#/billing"><span>▤</span> Billing & receipts</a><a class="side-link ${section==='inbox'?'active':''}" href="#/inbox"><span>▧</span> Messages</a><a class="side-link ${section==='support'?'active':''}" href="#/support"><span>✉</span> Support tickets</a><a class="side-link ${section==='account'?'active':''}" href="#/account"><span>⚙</span> Account & security</a>${state.user?.role==='admin'?`<a class="side-link ${section==='adminwallet'?'active':''}" href="#/adminwallet"><span>＄</span> Admin wallet</a><a class="side-link ${section==='admin'?'active':''}" href="#/admin"><span>◈</span> Admin centre</a>`:''}<button class="side-link" style="text-align:left;background:transparent;border:0;width:100%" data-action="logout"><span>↗</span> Sign out</button></nav><div class="side-divider"></div><div class="hn-sidebar-tip"><span>✧</span><strong>Welcome to HostNova</strong><p>Your domains. Your hosting. One connected space.</p></div><div class="profile-bits"><strong>${esc(state.user?.name)}</strong>${esc(state.user?.email)}</div></aside>`;}
function cartWidgets(){
 if(!state.user||state.user.role==='admin')return '';
 const h=state.cart.hosting,p=h&&packageById(h.id),invoices=pendingCpanelInvoices(),domainInvoices=pendingDomainInvoices();
 const totalPending=invoices.reduce((n,o)=>n+Number(o.usd_cents||0),0);
 const summary=(invoices.length||domainInvoices.length)?`${domainInvoices.length?domainInvoices.length+' saved domain invoice(s) · ':''}${invoices.length?invoices.length+' saved cPanel invoice'+(invoices.length===1?'':'s'):''} · Resume payment from cart`:cartCount()?`${cartCount()} selected · ${combinedTotalDisplay()}`:'Your cart is empty';
 return `<div class="hn-cart-dock"><div><span class="hn-cart-dock-icon">▤</span><span><strong>${summary}</strong><small>${invoices.length?'Your unpaid invoices are saved to your account':state.cart.domains.length?'Live Dynadot quotes only; unpriced names excluded from total':'Hosting price preview only'}</small></span></div><button class="btn" data-action="cart-open">View cart <span>↗</span></button></div>${state.cartOpen?`<div class="hn-cart-shade" data-action="cart-close" aria-hidden="true"></div><aside class="hn-cart-drawer" role="dialog" aria-modal="true" aria-label="Your selection"><div class="hn-cart-top"><div><span class="hn-kicker">HOSTNOVA CART</span><h2>Your selection <span>(${cartCount()})</span></h2></div><div class="hn-cart-top-actions"><button type="button" class="btn btn-secondary btn-sm" data-action="cart-refresh" aria-label="Refresh cart payment statuses">Refresh ↻</button><button aria-label="Close cart" data-action="cart-close">✕</button></div></div><div class="hn-cart-scroll">${!cartCount()?'<div class="hn-cart-empty">Your cart is empty. Search domains or choose a cPanel plan to begin.</div>':''}${domainCartInvoices()}${invoices.map(o=>`<div class="hn-cart-item hn-invoice-cart-item"><div class="hn-cart-item-icon">▣</div><div><strong>${esc(o.desired_name)} · ${esc(o.plan_id)}</strong><small>Saved invoice ${esc(o.invoice_reference||o.id.slice(0,8))}<br/>${cpanelInvoiceNeedsReview(o)?'Payment submitted — pending verification':o.invoice_state==='ready'?'Unpaid — reopen any time':'Payment setup unavailable'} · Monthly</small><b>${fmt(o.usd_cents)} USD</b><div class="hn-cart-invoice-action">${cpanelInvoiceAction(o)}${!cpanelInvoiceNeedsReview(o)?`<details class="hn-cart-more"><summary aria-label="cPanel invoice options" title="Invoice options">⋮</summary><div class="hn-cart-more-panel"><button type="button" data-action="cpanel-cancel-invoice" data-id="${esc(o.id)}">Cancel unpaid cPanel invoice</button></div></details>`:''}</div></div></div>`).join('')}${state.cart.domains.map(d=>`<div class="hn-cart-item"><div class="hn-cart-item-icon">◎</div><div><strong>${esc(d)}</strong><small>Domain selection · final availability checked at checkout<br/>Indicative first-year price</small><b>${domainPriceEstimate(d)}</b></div><details class="hn-cart-more"><summary aria-label="Options for ${esc(d)}" title="Selection options">⋮</summary><div class="hn-cart-more-panel"><button type="button" data-action="cart-remove-domain" data-domain="${esc(d)}">Remove from cart</button></div></details></div>`).join('')}${p?`<div class="hn-cart-item"><div class="hn-cart-item-icon">▣</div><div><strong>${esc(p.name)} cPanel hosting</strong><small>New selection · ${esc(h.period)} · ${esc(p.storage)}</small><b>${fmt(cartAmount())}</b></div><details class="hn-cart-more"><summary aria-label="Hosting selection options" title="Selection options">⋮</summary><div class="hn-cart-more-panel"><button type="button" data-action="cart-remove-hosting">Remove hosting selection</button></div></details></div>`:''}</div><div class="hn-cart-bottom">${invoices.length?`<div class="hn-cart-summary hn-cart-grandtotal"><span>Saved invoice(s) awaiting payment</span><strong>${fmt(totalPending)}</strong></div>`:''}<div class="hn-cart-summary hn-cart-subtotal"><span>Domain estimate / year</span><strong>${domainTotalDisplay()}</strong></div><div class="hn-cart-summary hn-cart-subtotal"><span>New hosting preview</span><strong>${fmt(cartAmount())}</strong></div><p>Saved cPanel invoices are separate from new selections. Open the original invoice to pay. Payment remains unconfirmed until manually verified.</p><button class="btn" style="width:100%" data-action="cart-checkout" ${cartCount()?'':'disabled'}>Review & checkout →</button><button class="btn btn-ghost" style="width:100%;margin-top:7px" data-action="cart-close">Keep browsing</button></div></aside>`:''}`;
}

function cpanelStatus(o){
 if(o.status==='active'||o.status==='ready')return '<span class="pill active">Active</span>';
 if(['pending','waitlist'].includes(o.status))return '<span class="pill pending">Pending activation</span>';
 if(o.provider_status==='customer_reported_payment')return '<span class="pill pending">Pending · payment review</span>';
 return '<span class="pill pending">Awaiting payment</span>';
}
function cpanelLoginHref(value){
  const raw=String(value||'').trim();
  if(!raw || raw.startsWith('//') || /[\s\\]/.test(raw))return '';
  if(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw))return '';
  if(/^https?:/i.test(raw) && !/^https?:\/\//i.test(raw))return '';
  try{
    const result=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
    return ['http:','https:'].includes(result.protocol) && result.hostname.includes('.') && !result.hostname.endsWith('.') && !result.hostname.includes('..') && !result.username && !result.password ? result.href : '';
  }catch{return '';}
}
function manualCpanelCustomer(){
 const cfg=state.manualConfig,orders=state.manualOrders||[];
 const plans=cfg?.plans||state.cfg?.plans||defaults;
 const coins=cfg?.coins||[];
 return `<section class="hn-manual-section"><div class="hn-manual-hero"><div><span class="hn-kicker">WEB HOSTING · MONTHLY PLANS</span><h2>Bulletproof cPanel hosting</h2><p>Choose your hosting package, receive your invoice, and manage your service from your HostNova account.</p><small>All hosting services are subject to provider terms and our acceptable-use policy.</small></div><div class="hn-manual-steps"><span>01 · Choose package</span><span>02 · Pay invoice</span><span>03 · Activation pending</span><span>04 · Access cPanel</span></div></div>
 ${cfg&&!cfg.payment_enabled?`<div class="notice mb20">cPanel payment checkout is currently paused. You can view your plan, but live wallet instructions are not available until the administrator enables direct payments.</div>`:''}<div class="surface hn-manual-box"><div class="card-header"><h3>Order cPanel hosting</h3><span class="muted">Two monthly plans · direct crypto invoice</span></div>
 <form class="form hn-manual-request" data-form="manual-request"><div class="field"><label>Preferred website or domain name</label><input class="input" name="desired_name" required minlength="3" maxlength="100" placeholder="yourbrand.com or yourbrand"/><p class="help">Enter your preferred name or a domain you already own. Domain registration is not included. If the requested name cannot be used, a similar option may be offered for your approval.</p></div><div class="hn-manual-grid"><div class="field"><label>Hosting package</label><select class="input" name="plan_id">${plans.map(p=>`<option value="${esc(p.id)}" ${state.preferredCpanelPlan===p.id?'selected':''}>${esc(p.name)} · ${fmt(p.price_month_cents)}/month</option>`).join('')}</select></div><div class="field"><label>Billing cycle</label><div class="hn-fixed-cycle">Monthly <span>1 month</span></div><input type="hidden" name="period" value="monthly"/></div></div>
 <div class="field"><label>Pay with cryptocurrency</label><select class="input" name="coin" required>${coins.length?coins.map(c=>`<option value="${esc(c.id)}">${esc(c.label)} · ${esc(c.network)}</option>`).join(''):'<option value="">Payment wallets not configured — contact HostNova</option>'}</select><small class="help">The invoice shows the USD price, receiving address and network. Confirm the coin equivalent before transfer.</small></div>
 <label class="hn-manual-checkbox"><input type="checkbox" name="fallback_allowed" checked/> I'm happy to consider a similar name if my first choice cannot be used.</label><div class="field"><label>Additional information (optional)</label><textarea name="notes" class="input" maxlength="400" rows="2" placeholder="Tell us anything relevant to your website setup"></textarea></div><button class="btn" type="submit" ${!cfg?.payment_enabled||!coins.length?'disabled':''}>Submit & generate invoice →</button></form>
 <p class="help mt20">Orders are billed monthly in USD. After independently verified payment, status becomes <strong>Pending</strong> until HostNova delivers account access. No automatic cPanel setup or NOWPayments is used here.</p></div>
 <div class="hn-section-title mt20"><div><span class="hn-kicker">MY CPANEL</span><h3>My cPanel services</h3><p>Your invoices, activation status and hosting access.</p></div><span class="muted">${orders.length} service(s)</span></div>
 ${orders.length?orders.map(o=>{
 const paid=['pending','active','ready','waitlist'].includes(o.status);
 const active=['active','ready'].includes(o.status);
 const paymentExpired=['expired','failed','refunded'].includes(o.provider_status);
 const coin=coins.find(c=>c.id===o.pay_currency);
 return `<article class="surface hn-manual-order"><div class="hn-manual-head"><div><strong>${esc(o.desired_name)}</strong><small>Invoice ${esc(o.invoice_reference||("HNCP-"+o.id.slice(0,8).toUpperCase()))} · ${esc(o.plan_id)} · Monthly · ${fmt(o.usd_cents)}</small></div>${cpanelStatus(o)}</div>
 <div class="hn-invoice-summary"><div><span>Billing cycle</span><strong>Monthly</strong></div><div><span>Invoice amount</span><strong>${fmt(o.usd_cents)} USD</strong></div><div><span>${active?'Next renewal':'Payment'}</span><strong>${active&&o.renewal_due_at?date(o.renewal_due_at):paid?'Payment confirmed':o.provider_status==='customer_reported_payment'?'Transaction submitted · review pending':o.invoice_state==='ready'?'Awaiting payment':'Not available yet'}</strong></div></div>
 ${!paid?`<div class="hn-crypto-invoice"><h4>Payment invoice</h4>${o.invoice_state==='ready'&&o.wallet_address&&!paymentExpired?`<strong>${fmt(o.usd_cents)} USD payable using ${esc(o.pay_currency?.toUpperCase()||'')} · ${esc(coin?.network||'Selected network')}</strong><p class="help">Send the correct USD-equivalent in the selected coin to this address on the specified network. Crypto exchange rates change; contact support to confirm the coin quantity before transfer. Wrong-network transfers may be lost.</p>${o.payment_review_note?`<p class="notice">Payment proof correction requested: ${esc(o.payment_review_note)}</p>`:''}<div class="hn-invoice-actions"><button class="btn btn-sm" type="button" data-action="manual-open-invoice" data-id="${esc(o.id)}">${o.provider_status==='customer_reported_payment'?'View invoice & payment QR':'Open payment popup · QR & wallet →'}</button>${o.provider_status==='customer_reported_payment'?`<span class="pill pending">Transaction submitted successfully · awaiting verification</span><button class="btn btn-secondary btn-sm" data-action="manual-check-payment" data-id="${esc(o.id)}">Check review status</button>`:''}</div><p class="help">${o.provider_status==='customer_reported_payment'?'Your panel is Pending while payment is checked. It becomes Active only after payment verification and cPanel delivery.':'Click to view wallet address, QR code, amount and network. Once paid, submit the genuine blockchain transaction ID.'}</p>`:`<p class="help">${paymentExpired?'The payment invoice expired or failed. Do not send funds to the address previously shown. Contact support for a new invoice.':o.invoice_state==='needs_review'?'Your invoice needs a payment-service review. Please contact support.':'Your USD invoice is saved. Cryptocurrency payment instructions are temporarily unavailable; do not send funds until payment details appear here.'}</p>${o.invoice_state==='unavailable'&&cfg?.payment_enabled?`<button class="btn btn-sm" data-action="manual-issue-payment" data-id="${esc(o.id)}">Get payment instructions</button>`:''}`}</div>`:`<p class="help">${active?'Your cPanel service is active.':'Payment confirmed. Your cPanel access is being prepared. We will update this page when it is ready.'}</p>`}
 ${active?`<div class="hn-ready-access"><p><b>cPanel username:</b> ${esc(o.cpanel_username||'Not assigned')}</p><p><b>Login:</b> ${cpanelLoginHref(o.cpanel_url)?`<a class="link" href="${esc(cpanelLoginHref(o.cpanel_url))}" rel="noopener noreferrer" target="_blank">Open cPanel ↗</a>${cpanelLoginHref(o.cpanel_url).startsWith('http://')?'<small class="help">This server uses HTTP without encryption. Do not enter passwords unless you trust the destination; request an HTTPS link from HostNova support.</small>':''}`:'Contact support'}</p>${o.password_claimed_at?'<p class="help">Temporary password already viewed. You may reset it in cPanel or contact support.</p>':`<button class="btn btn-sm" data-action="manual-reveal" data-id="${esc(o.id)}">Reveal temporary password</button>`}</div>`:''}</article>`;
 }).join(''):'<div class="empty"><h3>No cPanel services yet</h3><p>Select a package above to create your first invoice.</p></div>'}
 </section>`;
}
function manualCpanelAdmin(){
 const a=state.manualAdmin;
 if(!a)return '<div class="surface mb20"><p>Loading cPanel service orders…</p></div>';
 const lifetime=a.lifetime||{};
 const totalOrders=Number(lifetime.total_orders??a.orders.length);
 const paidCount=Number(lifetime.confirmed_payments??0);
 const paidGross=Number(lifetime.confirmed_gross_cents??0);
 const cnt=a.orders.filter(o=>['pending','waitlist','ready'].includes(o.status)).length;
 const completedCount=a.orders.filter(o=>o.status==='active').length;
 const unpaidCount=a.orders.filter(o=>!['pending','waitlist','ready','active'].includes(o.status)).length;
 const filter=state.adminCpanelFilter||'action';
 const visible=a.orders.filter(o=>filter==='all'||(filter==='active'?o.status==='active':filter==='action'?['pending','waitlist','ready'].includes(o.status):!['pending','waitlist','ready','active'].includes(o.status)));
 return `<div class="surface mb20"><div class="card-header"><h3>cPanel orders & activation queue</h3><span class="muted">${totalOrders} all-time orders · showing ${a.orders.length} recent</span></div>
 <div class="hn-cpanel-lifetime" aria-label="All-time cPanel confirmed payments">
   <div><small>All-time cPanel payments accepted</small><strong>${fmt(paidGross)}</strong><span>USD · verified payments only</span></div>
   <div><small>Confirmed payments</small><strong>${paidCount.toLocaleString()}</strong><span>Recorded across all orders</span></div>
 </div>
 <p class="help">This is gross cPanel revenue recorded since launch, before processing/network fees and any refunds. Unpaid invoices and customer-reported transfers awaiting verification are excluded.</p>
 <p class="help">Verify direct cPanel deposits independently on-chain before activation. No third-party hosting supplier or automatic cPanel provisioning is required. Password encryption: ${a.delivery_enabled?'READY':'NOT CONFIGURED'}.</p>
 <div class="notice mb20"><strong>Telegram cPanel alerts: ${a.telegram?.configured?'Configured':'Needs setup'}</strong><p class="help">Get alerts for new invoices, payment claims, payment verification and panel delivery. These alerts never include wallet secrets or customer passwords.</p><button type="button" class="btn btn-secondary btn-sm" data-action="cpanel-telegram-test" ${a.telegram?.configured?'':'disabled'}>🔔 Send test Telegram alert</button>${a.telegram?.configured?'':'<p class="help">Add MANUAL_CPANEL_TELEGRAM_BOT_TOKEN and MANUAL_CPANEL_TELEGRAM_CHAT_ID in Render, then redeploy.</p>'}</div>
 <nav class="hn-cpanel-filter-tabs" aria-label="Filter cPanel orders">
 ${[['action','Needs activation',cnt],['unpaid','Awaiting payment',unpaidCount],['active','Activated',completedCount],['all','All',a.orders.length]].map(([id,label,count])=>`<button class="hn-cpanel-filter ${filter===id?'active':''}" type="button" data-action="admin-cpanel-filter" data-filter="${id}" aria-pressed="${filter===id}">${label} <strong>${count}</strong></button>`).join('')}
 </nav>
 <div class="mt20">${visible.length?visible.map(o=>o.status==='active'?`<div class="hn-cpanel-completed" id="hn-cpanel-order-${esc(o.id)}">
  <div class="hn-cpanel-completed-row"><div class="hn-cpanel-completed-details"><span class="hn-cpanel-completed-icon" aria-hidden="true">✓</span><div><strong>${esc(o.desired_name)}</strong><small>${esc(o.customer_name)} · ${esc(o.customer_email)}</small>${adminEventTime(o.created_at,'Ordered')}${adminEventTime(o.delivered_at,'Activated')}<small>${esc(o.plan_id)} · Monthly · ${fmt(o.usd_cents)} · ${esc(o.invoice_reference||('HNCP-'+o.id.slice(0,8).toUpperCase()))}</small></div></div><div class="hn-cpanel-completed-actions">${cpanelStatus(o)}<button type="button" class="btn btn-secondary btn-sm" data-action="admin-cpanel-manage" data-id="${esc(o.id)}" aria-expanded="${state.adminCpanelEditingId===o.id?'true':'false'}" aria-controls="hn-cpanel-editor-${esc(o.id)}">${state.adminCpanelEditingId===o.id?'Close ✕':'Manage →'}</button></div></div>
  ${state.adminCpanelEditingId===o.id?`<div class="hn-cpanel-completed-editor" id="hn-cpanel-editor-${esc(o.id)}"><div class="hn-cpanel-completed-meta"><span><b>Current login</b> ${esc(o.cpanel_url||'Not set')}</span><span><b>Username</b> ${esc(o.cpanel_username||'Not set')}</span><span><b>Payment status</b> ${esc(o.provider_status||'confirmed')}</span><span><b>Delivered</b> ${esc(adminTimeText(o.delivered_at))}</span></div><form class="form hn-manual-grid" data-form="manual-deliver" data-id="${esc(o.id)}"><div class="field"><label>cPanel login link</label><input class="input" name="login_url" type="text" inputmode="url" autocapitalize="off" spellcheck="false" required maxlength="280" value="${esc(o.cpanel_url||'')}" placeholder="www.server.com or http://server.com:2082"/><small class="help">Accepts www.server.com, server.com, https://server.com:2083 or http://server.com:2082. Links without a prefix use HTTPS automatically; HTTP is not encrypted.</small></div><div class="field"><label>cPanel username</label><input class="input" name="username" required maxlength="16" value="${esc(o.cpanel_username||'')}" placeholder="websiteuser"/></div><div class="field"><label>New temporary password (optional)</label><input class="input" name="temporary_password" type="password" minlength="12" maxlength="128" autocomplete="new-password" placeholder="Leave blank to keep existing password"/><small class="help">Leave blank to keep the current password. Set a new one only if you need to rotate credentials; the customer will be able to reveal the replacement once.</small></div><button class="btn btn-sm" type="submit">Save cPanel changes</button></form><p class="help">Changes to login information send the customer a dashboard notice and email. Passwords are never included in emails.</p></div>`:''}</div>`:`<div class="hn-manual-admin-order hn-cpanel-unactivated" id="hn-cpanel-order-${esc(o.id)}"><div class="hn-manual-head"><div><strong>${esc(o.desired_name)}</strong><small>${esc(o.customer_name)} · ${esc(o.customer_email)} · ${fmt(o.usd_cents)}</small>${adminEventTime(o.created_at,'Order received')}${o.verified_at?adminEventTime(o.verified_at,'Payment verified'):''}</div>${cpanelStatus(o)}<button type="button" class="btn btn-secondary btn-sm" data-action="admin-cpanel-manage" data-id="${esc(o.id)}" aria-expanded="${state.adminCpanelEditingId===o.id?'true':'false'}">${state.adminCpanelEditingId===o.id?'Close ✕':'Manage →'}</button></div>
 ${state.adminCpanelEditingId===o.id?`<div class="hn-cpanel-workflow"><p class="help">Plan: ${esc(o.plan_id)} · Billing: monthly · Invoice ${esc(o.invoice_reference||('HNCP-'+o.id.slice(0,8).toUpperCase()))} · Payment status: ${esc(o.provider_status||'not reported')}</p><p class="help">${adminEventTime(o.created_at,'Invoice created')}${o.verified_at?adminEventTime(o.verified_at,'Payment verified'):''}${o.delivered_at?adminEventTime(o.delivered_at,'Activated'):''}</p><p class="help">Payment network: ${esc(o.network||o.pay_currency||'not assigned')} · Receiving address: ${esc(o.wallet_address||'not assigned')}${o.tx_hash?` · <strong>Customer transaction ID:</strong> ${esc(o.tx_hash)}`:''}</p>
 ${['pending','active','waitlist','ready'].includes(o.status)?`<form class="form hn-manual-grid" data-form="manual-deliver" data-id="${esc(o.id)}"><div class="field"><label>cPanel login link</label><input class="input" required type="text" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="280" name="login_url" value="${esc(o.cpanel_url||'')}" placeholder="www.server.com or http://server.com:2082"/><small class="help">Use https://, http://, www. or a server hostname. Missing prefixes default to HTTPS. HTTP links are not encrypted.</small></div><div class="field"><label>cPanel username</label><input class="input" name="username" value="${esc(o.cpanel_username||'')}" required maxlength="16" placeholder="websiteuser" /></div><div class="field"><label>Temporary password (encrypted; displayed once)</label><input class="input" name="temporary_password" type="password" required minlength="12" autocomplete="off" /></div><button class="btn btn-sm" type="submit">${o.status==='active'?'Update access details':'Activate service & deliver access'}</button></form>`:''}
 ${o.status==='awaiting_payment'?`<form class="form mt20" data-form="cpanel-payment-confirm" data-id="${esc(o.id)}"><p class="help">Invoice awaiting independent on-chain verification. Customer status: ${esc(o.provider_status||'not reported')}.</p><div class="field"><label>Verified blockchain transaction ID</label><input class="input" name="transaction_reference" required minlength="32" maxlength="120" value="${esc(o.tx_hash||'')}" placeholder="Blockchain transaction hash"/><p class="help">Verify this exact transaction against the saved wallet address and selected blockchain in an independent explorer before confirming.</p></div><label><input type="checkbox" name="verified" required/> I independently verified the chain, destination address, USD-equivalent amount, and confirmations.</label><button class="btn btn-sm" type="submit">Confirm payment · move to Pending</button></form>${o.provider_status==='customer_reported_payment'?`<form class="form mt20" data-form="cpanel-payment-reject" data-id="${esc(o.id)}"><div class="field"><label>Return incorrect payment proof for correction</label><textarea class="input" name="reason" required minlength="12" maxlength="300" placeholder="Explain the problem (wrong chain, invalid transaction ID, incorrect amount, etc.)."></textarea></div><button class="btn btn-secondary btn-sm" type="submit">Request corrected TX ID</button></form>`:''}`:''}
 </div>`:''}</div>`).join(''):'<p class="help">No cPanel orders in this category.</p>'}</div></div>`;
}
function hostingPage(){if(!state.user)return authPage('login');return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar('hosting')}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">HOSTNOVA / HOSTING</span><h1>cPanel hosting</h1><p>Choose a package, pay an invoice and manage your cPanel services.</p></div></div>${manualCpanelCustomer()}${state.orders.length?`<details class="hn-standard-hosting"><summary>Other hosting subscriptions (${state.orders.length})</summary><div class="mt20">${myOrders()}</div></details>`:''}</div></div></main>`;}
function cartCheckout(){if(!state.user)return authPage('login');const h=state.cart.hosting,p=h&&packageById(h.id),hasDomains=!!state.cart.domains.length;const knownDomains=[...new Set([...state.orders.map(o=>o.domain),...state.ownedDomains.map(d=>d.domain)])];return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar()}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">REVIEW YOUR SELECTION</span><h1>Checkout & requests</h1><p>Review your details, generate a secure invoice, and follow the payment instructions to complete your order.</p></div></div>${cpanelSavedInvoicesSection()}${pendingDomainInvoices().length?`<section class="surface hn-checkout-box"><h3>Saved domain invoices (${pendingDomainInvoices().length})</h3><p class="help">Closing payment instructions does not remove a payable invoice. Expired invoices stay in your order history, but leave the active cart after 24 hours.</p>${domainCartInvoices()}</section>`:''}${!p&&!hasDomains&&!pendingCpanelInvoices().length&&!pendingDomainInvoices().length?`<div class="surface"><p>Your cart is empty.</p><a class="btn mt20" href="#/dashboard">Browse domains →</a></div>`:''}${hasDomains?`<section class="surface hn-checkout-box"><div class="hn-checkout-head"><span class="hn-quote-icon">◎</span><div><h3>Domain registration</h3><p>Choose your domain, complete your registration details, and track the order from your HostNova dashboard.</p></div></div><ul class="hn-quote-list">${state.cart.domains.map(d=>`<li><strong>${esc(d)}</strong><span>${domainPriceEstimate(d)} / first year</span></li>`).join('')}</ul>${state.cfg?.setup?.domain_orders_enabled?`<form class="form" data-form="domain-purchase"><h3>Purchase a domain</h3><div class="field"><label>Select domain</label><select class="input" name="domain" required>${state.cart.domains.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select><button type="button" class="btn btn-secondary btn-sm mt20" data-action="cart-refresh-quote">↻ Refresh live price</button></div><p class="help">Your first-year price is confirmed before payment. Select Refresh live price if you need an updated quote.</p><div class="grid-two"><div class="field"><label>Registrant full name</label><input class="input" name="reg_name" required value="${esc(state.user?.name||'')}"/></div><div class="field"><label>Registrant email</label><input class="input" type="email" name="reg_email" required value="${esc(state.user?.email||'')}"/></div><div class="field"><label>Country dialling code</label><input class="input" name="reg_phonecc" placeholder="234" required/></div><div class="field"><label>Phone number</label><input class="input" name="reg_phonenum" required placeholder="8012345678"/></div><div class="field"><label>Registrant country</label>${countryDropdown('reg_country',state.user?.country_code||state.user?.country||'NG','hnRegistrantCountry')}</div><div class="field"><label>State / Province</label><input class="input" name="reg_state" placeholder="Lagos"/></div><div class="field"><label>City</label><input class="input" name="reg_city" required/></div><div class="field"><label>Postal code</label><input class="input" name="reg_zip" required/></div></div><div class="field"><label>Street address</label><input class="input" name="reg_address1" data-hn-google-address="1" data-hn-country="reg_country" data-hn-google-address="reg_address1" required/></label><input type="hidden" name="reg_address1_place_id"/><p class="help hn-google-hint">Select an address suggestion for accurate registrant records.</p></div>${cryptoSelect('domain')}<div class="hn-checkout-directions" role="note"><strong>Complete your domain purchase</strong><ol><li>Review your domain and registration details.</li><li>Generate your secure invoice and follow the instructions on the payment page.</li><li>Return to HostNova to check your order and domain registration status.</li></ol><small>Payment confirmation is separate from domain registration. Your domain becomes active only after registration is confirmed.</small></div><label class="hn-check-own"><input name="agree" type="checkbox" required/> I confirm that my registrant details are correct, agree to the domain registration terms, and understand that future renewal prices may differ.</label><button class="btn" type="submit">Generate secure domain invoice →</button></form>`:`<p class="notice">Domain crypto checkout is currently paused by HostNova. The administrator must enable domain invoices after verifying live Dynadot quotations and the payment gateway.</p><button class="btn btn-secondary" data-action="submit-domain-cart">Request a domain quotation →</button>`}</section>`:''}${p?`<section class="surface hn-checkout-box"><div class="hn-checkout-head"><span class="hn-quote-icon">▣</span><div><h3>${esc(p.name)} cPanel hosting</h3><p>${esc(p.storage)} · ${esc(h.period)} subscription · ${fmt(cartAmount())} USD reference price</p></div></div><form class="form" data-form="cart-order"><div class="field"><label for="cartDomain">Domain you already own</label><input class="input" id="cartDomain" name="domain" list="savedDomainNames" placeholder="yourwebsite.com" value="${esc(state.cartDomain)}" required autocomplete="off"/><datalist id="savedDomainNames">${knownDomains.map(d=>`<option value="${esc(d)}"></option>`).join('')}</datalist><p class="help">You must control this domain. You can point it to HostNova after hosting activates.</p></div><label class="hn-check-own"><input type="checkbox" required name="confirmed_ownership"/> I confirm I own or control the domain above. I understand that new domains in the quote list are not yet registered.</label><div class="hn-total-bar"><span>Hosting only · ${esc(h.period)}</span><strong>${fmt(cartAmount())}</strong></div><button class="btn" type="submit">Create hosting order →</button></form><p class="help mt20">Use cPanel Hosting for your monthly subscription and direct crypto invoice. Domain quotes are never included in hosting invoices.</p></section>`:''}<div class="hn-checkout-foot"><a href="#/dashboard">← Back to overview</a><button class="btn btn-secondary" data-action="cart-open">Edit selection</button></div></div></div></main>`;}
function myOrders(){if(!state.orders.length)return `<div class="empty"><div class="emoji">▣</div><h3>No hosting accounts yet</h3><p>Choose a hosting plan to get started. You can use a domain you already own.</p><a class="btn mt20" href="#/hosting">Explore packages</a></div>`;
return `<div class="order-stack">${state.orders.map(o=>`<article class="order-card"><div class="order-top"><div><p>${esc(o.plan_name)} hosting</p><h3>${esc(o.domain)}</h3><p>Order ${esc(o.id.slice(0,8))} • ${date(o.created_at)}</p></div>${pill(o.status==='paid'?o.provision_status:o.status)}</div><div class="order-details"><div><span>Subscription</span><strong>${esc(o.billing_period)}</strong></div><div><span>Initial purchase price</span><strong>${fmt(o.amount_usd_cents)}</strong></div><div><span>cPanel username</span><strong>${esc(o.cpanel_username||'Not issued')}</strong></div><div><span>Next renewal</span><strong>${date(o.expires_at)}</strong></div></div><div class="order-actions">${o.status==='pending_payment'?`<button class="btn btn-sm" data-action="pay" data-id="${esc(o.id)}">Pay with crypto →</button><button class="btn btn-secondary btn-sm" data-action="wallet-pay" data-id="${esc(o.id)}">Pay from balance</button>${o.payment_reference?`<a class="btn btn-ghost btn-sm" href="#/payment?ref=${encodeURIComponent(o.payment_reference)}">Open crypto invoice</a>`:''}`:''}${o.status==='active'?`<button class="btn btn-sm" data-action="cpanel" data-id="${esc(o.id)}">Open cPanel ↗</button><button class="btn btn-secondary btn-sm" data-action="renew" data-id="${esc(o.id)}">Renew ${esc(o.billing_period)} hosting</button>`:''}${o.status==='paid'?`<span class="help">${o.provision_status==='needs_review'?'Payment confirmed. Our team must review the hosting setup.':o.provision_status==='processing'?'Payment confirmed. Hosting is being created.':'Payment confirmed. Hosting activation is pending.'}</span>`:''}${state.cfg?.nameservers?.length?`<button class="btn btn-ghost btn-sm" data-action="copydns">Copy nameservers</button>`:''}</div></article>`).join('')}</div>`;}
function dashboard(){if(!state.user)return authPage('login');return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar('overview')}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">YOUR HOSTNOVA WORKSPACE</span><h1>Welcome back, ${esc(state.user.name.split(' ')[0])}<span class="hn-accent-dot">.</span></h1><p>Find a domain, add standalone cPanel hosting, and manage everything from one place.</p></div><button class="hn-outline-action" data-action="go-hosting">+ New hosting</button></div>${banner()}${state.inboxMessages?.some(m=>!m.read_at)?`<div class="notice mt20"><strong>✉ You have ${state.inboxMessages.filter(m=>!m.read_at).length} unread HostNova message(s).</strong> <a href="#/inbox">Open messages →</a></div>`:''}${state.domainOrders?.some(o=>o.payment_status==='finished'&&o.status==='needs_review')?'<div class="notice mt20"><strong>Domain payment received — registration needs support review.</strong> <a href="#/domains">Review your domain order →</a></div>':''}<div class="hn-wallet-strip"><span>HostNova Balance <strong>${fmt(state.wallet?.balance_cents||0)}</strong></span><a href="#/wallet">Manage balance →</a></div>${domainSearchCard()}${savedDomainsSection()}<div class="hn-quick-services"><div><span class="hn-kicker">KEEP EVERYTHING CONNECTED</span><h3>Hosting lives in its own space.</h3><p>View your active cPanel accounts, checkout status, hosting plans, and renewals on the separate Hosting page.</p></div><a class="btn btn-secondary" href="#/hosting">Go to cPanel hosting ↗</a></div></div></div></main>`;}
// Domain invoices may use OxaPay or legacy NOWPayments. Payment details render only
// from server-issued invoices; clicking 'Check payment' never self-approves a transfer.
function openDomainInvoicePopup(order){
 if(order?.payment_provider==='oxapay'){
  if(order.status!=='awaiting_payment'||domainInvoiceExpired(order)||!order.payment_id||!order.payment_url||!/^https:\/\/([a-z0-9-]+\.)*oxapay\.com\//i.test(order.payment_url))
   throw new Error('This OxaPay invoice is not payable. Please contact support or refresh your orders.');
  modal('OxaPay domain payment',`<div class="hn-payment-pop"><p><b>${esc(order.domain)}</b> · Invoice ${esc(order.reference)}</p><h3>${fmt(order.price_cents)} USD</h3><p class="help">Open your secure payment page, choose an available cryptocurrency and network, and follow the amount shown there. Do not use an expired link.</p>${order.expires_at?`<p class="hn-invoice-countdown" data-invoice-deadline="${esc(order.expires_at)}">Pay within ${durationText(domainInvoiceTimeRemaining(order))}</p>`:''}<p><a href="${esc(order.payment_url)}" target="_blank" rel="noopener noreferrer" class="btn">Open secure OxaPay checkout ↗</a></p><p class="help">After paying, return here and select “Check payment”. You can follow the registration status in your HostNova Domain Centre. Your domain is active only after registration is confirmed.</p></div>`,async()=>{
    const result=await api('/domain-orders/'+encodeURIComponent(order.id)+'/check-payment',{method:'POST',body:'{}'});
    await loadDomainOrders();toast('Domain status: '+result.status);
  },{submitText:'Check payment ↻'});
  return;
 }
 if(!order||order.status!=='awaiting_payment'||domainInvoiceExpired(order)||!order.payment_id||!order.pay_address||!order.pay_amount)
  throw new Error('This invoice does not have confirmed payment instructions. Contact support before transferring.');
 const qr='/api/domain-orders/'+encodeURIComponent(order.id)+'/qr.svg';
 const body=`<div class="hn-payment-pop"><p class="hn-invoice-number">Domain invoice <b>${esc(order.reference)}</b> · ${esc(order.domain)}</p>${order.expires_at?`<p class="hn-invoice-countdown" data-invoice-deadline="${esc(order.expires_at)}">Pay within ${durationText(domainInvoiceTimeRemaining(order))}</p>`:''}
  <div class="hn-payment-amount"><small>Domain registration · 1 year</small><strong>${fmt(order.price_cents)} USD</strong><span>Pay ${esc(order.pay_amount)} ${esc(String(order.pay_currency).toUpperCase())} · ${esc(order.network)}</span></div>
  <div class="hn-payment-qr-row"><div class="hn-payment-qr"><img src="${esc(qr)}" alt="QR of the exact NOWPayments domain invoice receiving address" width="216" height="216"/></div>
    <div class="hn-payment-wallet"><span class="hn-payment-label">PAYMENT ADDRESS</span><div class="hn-payment-address" id="hnDomainAddress">${esc(order.pay_address)}</div>
      <button type="button" class="btn btn-secondary btn-sm" id="hnCopyDomainWallet">Copy address</button><span class="hn-payment-label mt20">NETWORK · ${esc(order.network)}</span></div></div>
  <p class="hn-payment-caution">Send the exact amount on the indicated network and include any required memo or destination tag. Use this domain invoice only. After confirmation, check Domain Centre for your registration status. The domain becomes active after registration completes.</p>
  <p class="help">Payment status: <strong>${esc(order.payment_status||'waiting')}</strong>. If you have already transferred, select "I've paid — check status". It may take time for blockchain confirmations.</p></div>`;
 modal('Pay for your HostNova domain',body,async()=>{
   const result=await api('/domain-orders/'+encodeURIComponent(order.id)+'/check-payment',{method:'POST',body:'{}'});
   await loadDomainOrders();toast(result.status==='registered'?'Your domain has been registered and activated!':result.status==='paid'?'Payment verified. Waiting for automatic Dynadot registration using prepaid supplier credit.':'Payment/registration status: '+result.status);
 },{submitText:"I've paid — check status"});
 const copy=$('#hnCopyDomainWallet');copy?.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(order.pay_address);copy.textContent='Copied ✓';}
  catch{const el=$('#hnDomainAddress'),sel=window.getSelection(),r=document.createRange();r.selectNodeContents(el);sel.removeAllRanges();sel.addRange(r);toast('Address highlighted; copy the selection.');}
 });
}
function domainOrderSection(){const orders=state.domainOrders||[];return `<section class="surface mt20"><div class="card-header"><h3>My domain payments, invoices & history</h3><span class="muted">${orders.length} orders</span></div>${orders.length?orders.map(o=>`<div class="hn-manual-admin-order"><div class="hn-manual-head"><div><strong>${esc(o.domain)}</strong><small>${fmt(o.price_cents)} · 1 year · ${date(o.created_at)}</small><small>${esc(o.reference)}</small></div>${pill(o.status)}<a class="btn btn-ghost btn-sm" href="/domain-receipts/${esc(o.id)}" target="_blank" rel="noopener">${o.payment_status==='finished'?'Receipt':'Invoice'} ↗</a></div>${o.status==='awaiting_payment'&&!domainInvoiceExpired(o)?`<p class="help">Payment due: <strong>${o.payment_provider==='oxapay'?`${fmt(o.price_cents)} via OxaPay`:esc(o.pay_amount||'Pending')+' '+esc(String(o.pay_currency||'').toUpperCase())+' on '+esc(o.network)}</strong>.</p>${o.expires_at?`<p class="hn-invoice-countdown" data-invoice-deadline="${esc(o.expires_at)}">Time remaining ${durationText(domainInvoiceTimeRemaining(o))}</p>`:''}<button class="btn btn-sm mt20" data-action="domain-open-invoice" data-id="${esc(o.id)}">Continue payment</button><button class="btn btn-secondary btn-sm mt20" data-action="domain-cancel-invoice" data-id="${esc(o.id)}">Cancel invoice</button><button class="btn btn-secondary btn-sm mt20" data-action="domain-check-payment" data-id="${esc(o.id)}">Check payment</button>`:''}${(o.status==='expired'||domainInvoiceExpired(o)&&o.status==='awaiting_payment')?'<p class="notice">30-minute payment window expired. Do not pay this invoice. If funds were sent, contact support with its reference.</p>':''}${o.status==='cancelled'?'<p class="help">Cancelled by customer; invoice retained for accounting.</p>':''}${o.status==='paid'?'<div class="notice">✓ Payment verified · waiting for Dynadot registration. Supplier credit and domain ownership must be confirmed.</div>':''}${o.status==='registered'?'<div class="notice good">✓ Domain registered at Dynadot.</div>':''}${['needs_review','late_payment_review'].includes(o.status)?'<p class="notice">Payment or registration requires review. If payment was confirmed, HostNova support will contact you about registering the domain or a refund. Do not pay again.</p><a href="#/support" class="btn btn-secondary btn-sm mt20">Contact support ↗</a>':''}</div>`).join(''):'<p class="muted">No domain purchase invoices yet.</p>'}</section>`;}

function domains(){return `<main class="inner-page hn-client-page"><div class="container ${state.user?'app-grid':''}">${state.user?sidebar('domains'):''}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">HOSTNOVA / DOMAINS</span><h1>Domain centre</h1><p>Search domains, purchase using cryptocurrency, and view registration status.</p></div></div>${domainSearchCard()}${state.user?domainOrderSection():''}${state.user?savedDomainsSection():`<div class="notice mt20"><a href="/#/register">Create an account</a> to keep selected domains and send enquiries.</div>`}${state.user?`<div class="surface mt20"><div class="card-header"><h3>My registration enquiries</h3><span class="muted">Quotes only</span></div>${state.requests.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Domain</th><th>Requested</th><th>Status</th></tr></thead><tbody>${state.requests.map(r=>`<tr><td><strong>${esc(r.domain)}</strong></td><td>${date(r.created_at)}</td><td>${pill(r.status)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No requests yet. Choose a suggested domain and submit an enquiry from your cart.</p>'}</div>`:''}<p class="notice mt20">A suggestion does not indicate domain availability. Only a connected registrar API can check or reserve a name. Domain purchases require the live registrar and configured domain payment gateway. Sandbox searches are for testing only.</p></div></div></main>`;}
function walletPage(){if(!state.user)return authPage('login');const w=state.wallet||{balance_cents:0,topups:[],history:[],deposits_enabled:false};
 return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar('wallet')}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">HOSTNOVA / ACCOUNT CREDIT</span><h1>HostNova Balance</h1><p>Deposit supported cryptocurrency and spend the USD service credit on HostNova products.</p></div></div>
 <section class="hn-wallet-hero"><div><small>AVAILABLE SERVICE CREDIT · USD</small><strong>${fmt(w.balance_cents)}</strong><p>Use for hosting orders and future eligible domain registrations.</p></div><span class="hn-wallet-coin">＄</span></section>
 <p class="notice mt20"><strong>Important:</strong> This is a non-transferable HostNova service credit, not a bank account, crypto wallet or investment. No cash withdrawals or transfers to other users. Refunds where required are reviewed by support under our refund terms. Crypto is converted to a fixed USD credit upon verified payment; no coin balance is stored.</p>
 <div class="surface mt20"><div class="card-header"><h3>Add balance with crypto</h3><span class="muted">BTC, USDT & more</span></div>
 ${w.deposits_enabled?`<form class="form hn-wallet-form" data-form="wallet-topup"><div class="grid-two"><div class="field"><label>USD credit amount</label><input class="input" name="amount_usd" inputmode="decimal" type="number" min="5" max="1000" step="0.01" placeholder="25.00" required/></div>${cryptoSelect()}</div><label class="hn-wallet-terms"><input type="checkbox" name="accept_terms" required/> I understand this is USD service credit for HostNova purchases only, with no external transfers or self-service withdrawals. Applicable refund rights still apply.</label><button class="btn" type="submit">Create secure deposit invoice →</button></form>`:`<p class="notice">Crypto balance deposits are not enabled yet. We must complete payment reconciliation and applicable compliance checks before taking customer funds.</p>`}
 </div>
 ${w.topups?.length?`<div class="surface mt20"><div class="card-header"><h3>Deposit history</h3></div><div class="hn-wallet-records">${w.topups.map(p=>`<div class="hn-wallet-row"><div><strong>${fmt(p.amount_usd_cents)}</strong><small>${esc(p.pay_currency.toUpperCase())} · ${date(p.created_at)} · ${esc(p.status)}</small></div>${p.status==='initiated'?`<button class="btn btn-secondary btn-sm" data-action="wallet-invoice" data-ref="${esc(p.reference)}">View invoice</button>`:''}</div>`).join('')}</div></div>`:''}
 ${w.topups?.find(p=>p.reference===state.walletRef && p.status==='initiated')?(() => {const p=w.topups.find(x=>x.reference===state.walletRef);return `<div class="surface mt20 hn-wallet-invoice"><div class="card-header"><h3>Payment instructions · ${fmt(p.amount_usd_cents)}</h3>${pill(p.status)}</div><p>Send exactly <strong>${esc(p.pay_amount||'—')} ${esc(p.pay_currency.toUpperCase())}</strong> on <strong>${esc(p.payment_network)}</strong> to the address below. Double-check the network.</p><div class="hn-wallet-address">${esc(p.pay_address||'Payment address pending')}</div>${p.payin_extra_id?`<p><strong>Required memo/tag:</strong> ${esc(p.payin_extra_id)}</p>`:''}<div class="table-actions"><button class="btn btn-secondary" data-action="wallet-copy">Copy address</button><button class="btn" data-action="wallet-check" data-ref="${esc(p.reference)}">Check confirmation ↻</button></div><p class="help">Only verified, fully confirmed payments add USD credit. Underpayments, wrong networks and expired quotes need support review.</p></div>`;})():''}
 <div class="surface mt20"><div class="card-header"><h3>Balance activity</h3><span class="muted">Latest 100</span></div>${w.history?.length?`<div class="hn-wallet-records">${w.history.map(t=>`<div class="hn-wallet-row"><div><strong>${esc(t.note)}</strong><small>${date(t.created_at)}</small></div><b class="${t.delta_cents>0?'wallet-positive':'wallet-negative'}">${t.delta_cents>0?'+':'−'}${fmt(Math.abs(t.delta_cents))}</b></div>`).join('')}</div>`:'<p class="muted">No wallet activity yet.</p>'}</div><p class="help mt20">For refunds, incorrect deposits or transfer questions, contact <a href="#/support">HostNova support</a>.</p>
 </div></div></main>`;
}
function billingPage(){
  if(!state.user)return authPage('login');
  return `<main class="inner-page"><div class="container app-grid">${sidebar('billing')}<div><div class="eyebrow">Account billing</div><h1 class="page-title" style="margin-top:14px">Payments & receipts.</h1><p class="page-subtitle">See verified payments, receipts and manual hosting renewals.</p><div class="surface"><div class="card-header"><h3>Payment history</h3><span class="muted">Latest 100</span></div>${state.payments.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Domain / Service</th><th>Transaction</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead><tbody>${state.payments.map(py=>`<tr><td><strong>${esc(py.domain)}</strong><br/><span class="muted">${esc(py.plan_name)}</span></td><td>${esc(py.kind==='renewal'?'Renewal':'Hosting purchase')}<br/><span class="help">${date(py.paid_at)} · ${esc(py.reference)}</span></td><td>${fmt(py.amount_usd_cents)}<div class="help">${esc(py.pay_amount||'')} ${esc((py.pay_currency||'').toUpperCase())}</div></td><td>${pill(py.status)}${py.kind==='renewal'&&py.status==='success'&&!py.applied_at?'<div class="help">Renewal needs admin review</div>':''}</td><td>${py.status==='success'?`<a class="btn btn-ghost btn-sm" href="/receipts/${esc(py.id)}" target="_blank" rel="noopener noreferrer">View receipt ↗</a>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No payments yet. Confirmed cryptocurrency transactions appear here.</p>'}</div><p class="notice mt20">Renewals are manual. You can renew an active service from My Hosting. Payment receipts confirm payment, not domain registration or cPanel activation.</p></div></div></main>`;
}
function supportPage(){
  if(!state.user)return authPage('login');
  const adminView=state.user.role==='admin';const d=state.ticketDetail;
  return `<main class="inner-page"><div class="container app-grid">${sidebar('support')}<div><div class="eyebrow">HostNova support</div><h1 class="page-title" style="margin-top:14px">${adminView?'Support inbox':'How can we help?'}</h1><p class="page-subtitle">${adminView?'Reply to customers and resolve technical or billing issues.':'Start a support ticket and follow replies in your account.'}</p>
  ${!adminView?`<div class="surface mb20"><div class="card-header"><h3>Open a new ticket</h3></div><form class="form" data-form="ticket"><div class="field"><label>What can we help with?</label><select class="input" name="category" required><option value="hosting">Hosting / activation</option><option value="technical">Technical issue</option><option value="billing">Billing / renewal</option><option value="domains">Domains / DNS</option><option value="other">Something else</option></select></div><div class="field"><label>Related hosting (optional)</label><select class="input" name="order_id"><option value="">General question</option>${state.orders.map(o=>`<option value="${esc(o.id)}">${esc(o.domain)}</option>`).join('')}</select></div><div class="field"><label>Subject</label><input class="input" name="subject" minlength="5" maxlength="120" required placeholder="Example: Need help connecting my domain"/></div><div class="field"><label>Describe your issue</label><textarea class="input" name="body" minlength="10" maxlength="4000" required placeholder="Share what happened and any error messages. Never send passwords or API keys."></textarea></div><button class="btn" type="submit">Submit support ticket →</button></form></div>`:''}
  <div class="surface mb20"><div class="card-header"><h3>${adminView?'Customer requests':'Your tickets'}</h3><span class="muted">Latest 100</span></div>${state.tickets.length?`<div class="ticket-list">${state.tickets.map(t=>`<button class="ticket-row ${d?.ticket.id===t.id?'selected':''}" data-action="viewticket" data-id="${esc(t.id)}"><span><strong>${esc(t.subject)}</strong><small>${esc(adminView?t.customer_email:t.category)}${adminEventTime(t.created_at,'Received')}${t.updated_at!==t.created_at?adminEventTime(t.updated_at,'Last update'):''}</small></span>${pill(t.status)}</button>`).join('')}</div>`:'<p class="muted">No support tickets yet.</p>'}</div>
  ${d?`<div class="surface ticket-thread"><div class="card-header"><div><h3>${esc(d.ticket.subject)}</h3><p class="muted">${esc(d.ticket.category)} · ${adminEventTime(d.ticket.created_at,'Received')}</p></div>${pill(d.ticket.status)}</div><div class="messages">${d.messages.map(m=>`<div class="ticket-message ${m.author_role==='admin'?'staff':''}"><div class="ticket-meta"><strong>${esc(m.author_name)}</strong>${m.author_role==='admin'?'<span>HostNova team</span>':''}${adminEventTime(m.created_at,'Sent')}</div><p>${esc(m.body)}</p>${Number(m.emails_failed||0)?`<button type="button" class="btn btn-secondary btn-sm" data-action="admin-retry-message-email" data-id="${esc(m.id)}">Retry failed email copies</button>`:''}</div>`).join('')}</div>${adminView?`<div class="field mt20"><label>Update ticket status</label><select class="input" data-ticketstatus="${esc(d.ticket.id)}">${['open','waiting_for_customer','resolved','closed'].map(st=>`<option value="${st}" ${d.ticket.status===st?'selected':''}>${esc(st.replaceAll('_',' '))}</option>`).join('')}</select></div>`:''}${d.ticket.status==='closed'?'<p class="help mt20">Closed ticket. The customer can open a new request.</p>':`<form class="form mt20" data-form="ticketreply" data-id="${esc(d.ticket.id)}"><div class="field"><label>Write a reply</label><textarea class="input" name="body" minlength="10" maxlength="4000" placeholder="Write your reply here" required></textarea></div><button class="btn" type="submit">Send reply →</button></form>`}</div>`:''}<p class="help mt20">Support messages are visible in the portal. Automatic email notifications are not connected yet.</p></div></div></main>`;
}
function providerBalanceSection(){const v=state.providerBalances;
 const threshold=Number(v?.low_balance_usd??50);
 const dyn=v?.dynadot||{}; const np=v?.nowpayments||{};
 return `<section class="surface mb20"><div class="card-header"><div><h3>Provider balances · Live overview</h3><p class="help">Read-only account balances from Dynadot and NOWPayments. You fund Dynadot manually only when you want to top up, not once per order.</p></div><button type="button" class="btn btn-secondary btn-sm" data-action="provider-balance-refresh">↻ Refresh balances</button></div>
  <div class="hn-invoice-summary"><div><span>Dynadot · prepaid USD credit</span><strong>${!v?'Loading…':dyn.available?fmt(dyn.available_cents):'Unavailable'}</strong><small>${dyn.available?(dyn.low?'⚠ Low registrar balance':'✓ Credit available'):(dyn.error||'Checking Dynadot')}</small></div><div><span>NOWPayments · merchant custody</span><strong>${!v?'Loading…':np.available?(np.custody_balances?.length?esc(np.custody_balances.length+' currencies'):'No stored custody funds'):'Unavailable'}</strong><small>${np.available?'Does not include external payout wallets':esc(np.error||'Checking NOWPayments')}</small></div></div>
  ${np.available&&np.custody_balances?.length?`<div class="hn-setup-status">${np.custody_balances.map(x=>`<span class="pill">${esc(x.coin)}: ${esc(String(x.amount))} available · ${esc(String(x.pending_amount))} pending</span>`).join('')}</div>`:''}
  <form class="form mt20" data-form="provider-balance-threshold"><div class="grid-two"><div class="field"><label>Low Dynadot credit alert · USD</label><input class="input" name="low_balance_usd" type="number" min="0" max="100000" step="0.01" value="${threshold}" required></div><div class="field" style="align-self:end"><button class="btn btn-secondary" type="submit">Save low-balance alert</button></div></div></form>
  <p class="help">${esc(v?.note||'Provider balances load independently and may be temporarily unavailable.')}${v?.checked_at?' · Checked '+esc(adminTimeText(v.checked_at)):''}</p></section>`;
}
function adminFinanceSection(){if(!state.adminRevenue)return '';
 const r=state.adminRevenue,f=state.financeSummary;
 const rangeCard=(label,v,starting)=>`<div class="hn-finance-period"><h4>${label}</h4><small>Since ${starting?date(starting):'—'} · Lagos time</small><div class="hn-finance-value">${fmt(v?.sales_cents||0)}</div><div class="hn-finance-grid"><span>cPanel confirmed <b>${fmt(v?.cpanel_cents||0)}</b></span><span>Registered domains <b>${fmt(v?.domain_cents||0)}</b></span><span>Registrar costs <b>${fmt(v?.cost_cents||0)}</b></span><span>Sales less recorded registrar costs <b>${fmt((v?.sales_cents||0)-(v?.cost_cents||0))}</b></span></div><p class="help">Paid, unregistered domains: ${fmt(v?.pending_domain_cents||0)} · Customer credit deposits: ${fmt(v?.credit_topups_cents||0)} (both excluded from earnings)</p></div>`;
 return `<section class="surface mb20"><div class="card-header"><div><h3>HostNova finance · earnings snapshot (USD)</h3><p class="help">Confirmed cPanel receipts and registered domain sales. Calendar week starts Monday; figures follow Africa/Lagos time.</p></div></div>
 ${f?`<div class="hn-finance-periods">${rangeCard('This week',f.week,f.week_start)}${rangeCard('This month',f.month,f.month_start)}</div>`:'<p class="help">Loading weekly and monthly snapshots…</p>'}
 <div class="hn-finance-exports"><h4>Download financial activity statement</h4><p class="help">Choose a period, then download a CSV spreadsheet or PDF statement. Reports are internal accounting summaries, not bank or NOWPayments settlement statements.</p><label for="hn-finance-statement-period">Report period</label><select class="input" id="hn-finance-statement-period"><option value="month">This month</option><option value="week">This week</option><option value="all">All recorded activity</option></select><div class="hn-finance-downloads"><button type="button" class="btn btn-sm" data-action="admin-finance-export" data-format="csv">Download CSV</button><button type="button" class="btn btn-secondary btn-sm" data-action="admin-finance-export" data-format="pdf">Download PDF</button></div><small>Statement includes confirmed cPanel sales, fulfilled domain sales, pending paid domains and confirmed customer credit top-ups as separate categories. Unpaid invoices are excluded.</small></div>
 <details class="hn-finance-lifetime"><summary>Lifetime accounting overview</summary><div class="hn-invoice-summary"><div><span>Registered domain sales</span><strong>${fmt(r.domain_gross_cents)}</strong></div><div><span>Registrar costs</span><strong>${fmt(r.domain_supplier_cost_cents)}</strong></div><div><span>cPanel payments confirmed</span><strong>${fmt(r.cpanel_confirmed_gross_cents)}</strong></div><div><span>Customer unused USD credit (liability)</span><strong>${fmt(r.customer_credit_liability_cents)}</strong></div></div><p class="help">${esc(r.notice)}</p></details>
 <p class="help">Not net profit: hosting infrastructure expenses, payment processing fees, settlement amounts, refunds, taxes and any off-platform transfers must be reconciled separately.</p></section>`;
}
function domainSetupChecklist(){const p=state.domainPreflight,c=p?.config||{};
 const fields=[['published_https','Public HTTPS / APP_URL'],['production','Render NODE_ENV=production'],
 ['database','Neon database'],['dynadot_live','DYNADOT_MODE=live'],['dynadot_key','DYNADOT_API_KEY'],
 ['dynadot_secret','DYNADOT_SECRET_KEY'],['domain_gateway_key','Selected gateway API key'],['verified_email_config','Email verification configured'],
 ['domain_orders_flag','ENABLE_DOMAIN_ORDERS=true'],['domain_registration_flag','ENABLE_DOMAIN_LIVE_REGISTRATION=true'],
 ['checkout_admin_switch','Accept new domain payments (admin switch)']];
 return `<section class="surface mb20"><div class="card-header"><div><h3>Domain launch · Connection checklist</h3><p class="help">One place to diagnose exactly what is blocking domain payments and activation. This check cannot spend money.</p></div><button class="btn btn-secondary btn-sm" data-action="domain-preflight" type="button">↻ Test domain connections</button></div>
 ${!p?'<p class="notice">Click “Test domain connections” for live, read-only Dynadot credit and Render configuration checks.</p>':`<div class="hn-setup-status">${fields.map(([k,label])=>`<span class="pill ${c[k]?'active':'pending'}">${c[k]?'✓':'⚠'} ${esc(label)}</span>`).join('')}</div>
 <p class="notice">Dynadot account credit: <strong>${p.credit?.ok?fmt(p.credit.available_cents):'Unavailable'}</strong>. ${p.credit?.ok?(p.credit.available_cents>0?'A positive balance was returned; the balance still must cover the exact domain cost.':'Fund your Dynadot account with USD credit.') :esc(p.credit?.reason||'Check registrar API access and allowed IP addresses.')}</p>
 <p class="help">${p.ready_to_take_new_orders?'✓ Required setup checks passed; run one low-cost real purchase test.':'Complete the missing checks, verify prepaid credit, then enable checkout.'} OxaPay/NOWPayments webhook delivery and real registration are verified only by an end-to-end transaction, not by this checklist.</p>`}
 <p class="help">For the first real test: 1) Fund Dynadot USD credit, 2) configure the active gateway (OxaPay Merchant API Key and payment methods), 3) verify Render flags, 4) save accepted coins and enable domain checkout below, 5) buy one inexpensive domain, 6) confirm its Dynadot ownership and HostNova Active status. No customer is charged by this diagnostic.</p></section>`;
}
function adminDomainPaymentSettings(){const v=state.adminSettings||{};const selected=v.domain_payment_coins||['btc','ltc','usdttrc20'];const ready=!!v.domain_checkout_environment_ready;
 return `<section class="surface mb20"><div class="card-header"><div><h3>Domain checkout · ${esc((v.domain_payment_provider||'oxapay').toUpperCase())}</h3><p class="help">For OxaPay, customers choose a supported coin and network on the secure hosted payment page. Legacy NOWPayments invoices continue to use their original provider; no cPanel wallets are involved.</p></div><span class="pill ${v.domain_checkout_enabled?'active':'pending'}">${v.domain_checkout_enabled?'CHECKOUT ENABLED':'CHECKOUT PAUSED'}</span></div>
 <div class="hn-setup-status"><span class="pill ${ready?'active':'pending'}">Server connections: ${ready?'ready':'needs configuration'}</span><span class="pill ${state.launchReadiness?.checks?.domain_registration_flag?'active':'pending'}">Registrar purchases: ${state.launchReadiness?.checks?.domain_registration_flag?'enabled separately':'awaiting separate approval'}</span></div>
 <form class="form mt20" data-form="domain-payment-settings"><p><strong>Accepted cryptocurrencies & networks</strong></p><div class="hn-domain-coins" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">${(v.available_domain_coins||[]).map(c=>`<label style="display:flex;gap:9px;align-items:center;border:1px solid #3a516c;border-radius:10px;padding:10px"><input type="checkbox" name="coin" value="${esc(c.id)}" ${selected.includes(c.id)?'checked':''}/><span>${esc(c.label)}<small style="display:block">${esc(c.network)}</small></span></label>`).join('')}</div>
 <label class="hn-manual-checkbox mt20"><input type="checkbox" name="enabled" ${v.domain_checkout_enabled?'checked':''}/> Accept new domain payments through ${esc((v.domain_payment_provider||'oxapay').toUpperCase())}</label>${v.domain_checkout_pause_reason?`<p class="notice"><strong>Registrar rejection safeguard:</strong> new payments were paused after Dynadot rejected a paid registration (${esc(v.domain_checkout_pause_reason)}). Investigate the affected order in Dynadot, fix the cause and resolve the customer's payment before reopening checkout.</p><label class="hn-manual-checkbox mt20"><input name="registrar_issue_resolved" type="checkbox"/> I checked Dynadot, resolved the registrar issue, and reviewed affected paid customers.</label>`:''}<p class="notice">Option A: maintain prepaid Dynadot USD credit. When the original payment gateway independently verifies payment, HostNova attempts automatic registration only with sufficient registrar credit and ENABLE_DOMAIN_LIVE_REGISTRATION=true. Pausing new checkout does not cancel fulfilment of already-paid orders. Use the Render registration flag to pause registrar charges. A paid name is not reserved until it is registered.</p><button class="btn" type="submit">Save accepted coins & checkout status</button></form>
 <p class="help">The selected gateway handles NEW domain payments; Dynadot separately deducts registrar credit. These balances are not linked or auto-transferred. Receipts and payment history are shown below.</p></section>`;
}
function adminDynadotSection(){return `<section class="surface mb20"><div class="card-header"><h3>Domain provider · Dynadot</h3><span class="muted">Admin only</span></div><form class="form" data-form="dynadot-test"><div class="field"><label>Check a domain</label><input class="input" required name="domain" placeholder="sampledomain.com" value="hostnovasample.com"/></div><button class="btn btn-secondary" type="submit">Run provider test</button></form>${state.dynadotTest?`<p class="notice mt20">Mode: ${esc(state.dynadotTest.mode)} · ${esc(state.dynadotTest.result?.availability)} · Cost: ${state.dynadotTest.result?.cost_cents?fmt(state.dynadotTest.result.cost_cents):'not available'}. ${esc(state.dynadotTest.notice||'')}</p>`:''}<div class="mt20"><p class="help">Prepaid registrar (Option A): you top up Dynadot account credit in advance → payment gateway confirms full payment → HostNova checks available supplier credit → automatically submits one registration → verifies domain ownership → Active. Low credit holds the order as paid/pending without a registrar charge. An uncertain registration result requires admin review before any retry.</p>${state.adminRevenue?`<p class="notice"><strong>Paid orders waiting for registration:</strong> ${state.adminRevenue.domain_pending_orders||0} · wholesale reserved: <strong>${fmt(state.adminRevenue.domain_pending_supplier_cost_cents||0)}</strong> · estimated markup before fees: <strong>${fmt(state.adminRevenue.domain_pending_estimated_markup_cents||0)}</strong> (NOT wallet balance).</p>`:''}<div class="hn-setup-status">${['domain_supplier','domain_gateway_credentials','domain_orders_flag','domain_registration_flag','production_mode','public_https'].map(k=>`<span class="pill ${state.launchReadiness?.checks?.[k]?'active':'pending'}">${esc(k.replaceAll('_',' '))}: ${state.launchReadiness?.checks?.[k]?'Ready':'Needs setup'}</span>`).join('')}</div>${state.adminRevenue?.domain_registration_review_count?`<p class="notice"><strong>${Number(state.adminRevenue.domain_registration_review_count)} paid domain order(s) need registration review.</strong> These customers have already paid; verify Dynadot before requesting another payment, and resolve or refund orders that cannot be fulfilled.</p>`:''}<h4>Recent domain orders</h4>${state.adminDomains.length?state.adminDomains.map(o=>`<div class="hn-wallet-row"><div><strong>${esc(o.domain)}</strong><small>${esc(o.customer_email)} · ${esc(o.status==='paid'?'Paid — awaiting automatic registrar registration':o.status)} · ${esc(o.payment_status||'pending')}</small><small>${esc(o.payment_provider||'NOWPayments')}: ${esc(o.payment_id||'Not created')} · ${esc(o.reference||'')} · ${esc(o.pay_currency||'')} ${esc(o.network||'')} </small>${['failed','needs_review','late_payment_review'].includes(o.status)?`<small class="notice">Diagnostic: ${esc(o.provider_error||o.payment_status||'Support review required')}</small>`:''}${adminEventTime(o.created_at,'Invoice created')}${o.registered_at?adminEventTime(o.registered_at,'Registered'):''}${o.payment_status==='finished'?`<small>Dynadot supplier due: ${fmt(o.supplier_cost_cents)} · estimated markup: ${fmt(o.price_cents-o.supplier_cost_cents)} (before fees)</small>`:''}</div><span>${fmt(o.price_cents)} <a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="/admin/domain-receipts/${esc(o.id)}">${o.payment_status==='finished'?'Receipt':'Invoice'} ↗</a>${o.status==='paid'&&o.payment_status==='finished'?`<button class="btn btn-sm" style="margin-left:12px" data-action="domain-register" data-id="${esc(o.id)}">Register from prepaid credit →</button>`:''}${o.status==='awaiting_payment'&&o.expires_at&&new Date(o.expires_at).getTime()<=Date.now()?`<button class="btn btn-secondary btn-sm" style="margin-left:12px" data-action="admin-release-expired-domain" data-id="${esc(o.id)}">Check expired payment & release if safe ↻</button>`:''}${o.status==='needs_review'&&o.payment_status==='creation_uncertain'&&!o.payment_id&&o.expires_at&&new Date(o.expires_at).getTime()<=Date.now()?`<button class="btn btn-secondary btn-sm" style="margin-left:12px" data-action="admin-review-uncertain-domain" data-id="${esc(o.id)}">Review uncertain payment invoice ↻</button>`:''}${['needs_review','paid','registering'].includes(o.status)&&o.payment_status==='finished'?`<button class="btn btn-secondary btn-sm" style="margin-left:12px" data-action="domain-reconcile" data-id="${esc(o.id)}">Check registry</button>`:''}</span></div>`).join(''):'<p class="help">No domain orders yet.</p>'}</div></section>`;}
function adminDirectWalletSection(){const wallets=state.manualAdmin?.wallets||[];
 return `<section class="surface mb20"><div class="card-header"><h3>Direct crypto addresses · cPanel</h3></div><p class="help">Configure the wallets that receive cPanel payments directly. These do not use NOWPayments. New invoices use the addresses enabled below.</p><form class="form" data-form="cpanel-wallet"><div class="grid-two"><div class="field"><label>Network</label><select class="input" name="network">${Object.entries({BTC:'Bitcoin (BTC)',USDT_TRC20:'USDT (TRC20)',USDT_ERC20:'USDT (ERC20)',ETH:'Ethereum',LTC:'Litecoin'}).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div><div class="field"><label>Receiving address</label><input class="input" name="wallet_address" required placeholder="Paste receiving address"/></div></div><label><input type="checkbox" name="enabled" checked/> Enable for new invoices</label><button class="btn btn-secondary" type="submit">Save address</button></form><p class="help mt20">Enabled: ${wallets.filter(w=>w.enabled).map(w=>w.network).join(', ')||'None'}. Only confirm payments after independently checking transaction ID, network, amount and confirmations.</p></section>`;}
function adminWalletPage(){if(state.user?.role!=='admin')return authPage('login');return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar('adminwallet')}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">HOSTNOVA / FINANCES</span><h1>Admin wallet & earnings</h1><p>Review service receipts, provider costs, customer credit obligations, and your receiving addresses.</p></div></div>${providerBalanceSection()}${adminFinanceSection()}${adminDirectWalletSection()}<div class="surface mt20"><h3>Domain payment settlement</h3><p class="help">NOWPayments is used exclusively for domain payments. Customer payments settle according to the payout wallet and settlement settings in your NOWPayments account, not automatically into the ledger above. Configure that destination securely at NOWPayments and reconcile their settlement statements against HostNova domain sales.</p></div></div></div></main>`;}
function businessSettingsSection(){const v=state.adminSettings||{};
 return `<section class="surface mb20"><div class="card-header"><div><h3>Business settings · USD pricing</h3><p class="help">Edit these values here without updating code or restarting HostNova. Settings are saved in Neon.</p></div></div>
 <form class="form" data-form="business-settings"><div class="grid-two"><div class="field"><label>Domain markup (%)</label><input class="input" name="domain_markup_percent" type="number" min="0" max="100" step="1" required value="${Number(v.domain_markup_percent??25)}"/><p class="help">25% means supplier cost × 1.25. Applies only to new domain quotations.</p></div>
 <div class="field"><label>Support email</label><input class="input" type="email" name="support_email" maxlength="180" required value="${esc(v.support_email||'support@hostnova.world')}"/></div></div><button class="btn" type="submit">Save business settings</button></form>
 <div class="hn-inbox-links mt20"><span class="pill ${v.domain_gateway_ready?'active':'pending'}">Domain checkout: ${esc(v.domain_payment_provider||'oxapay').toUpperCase()} · ${v.domain_gateway_ready?'Configured':'Credentials needed'}</span><span class="pill ${v.nowpayments_ready?'active':'pending'}">NOWPayments (legacy) · ${v.nowpayments_ready?'Connected':'Credentials needed'}</span><span class="pill ${v.resend_ready?'active':'pending'}">Resend email OTP · ${v.resend_ready?'Configured':'Credentials needed'}</span><span class="pill ${v.dynadot_ready?'active':'pending'}">Dynadot · ${v.dynadot_ready?'Configured':'Not connected'}</span></div>
 <p class="help mt20">API secrets are stored in server environment settings, never exposed to the browser. cPanel wallet addresses and hosting packages can already be edited in Admin Centre.</p></section>`;}
function accountSettingsSection(){if(state.user?.auth_source==='env_owner')return `<section class="surface mb20"><div class="card-header"><h3>Owner login & security</h3></div><p class="help">Your primary administrator email and password are managed securely in the private server environment, independently of customer passwords. To change them, run GENERATE-OWNER-ADMIN-HASH.bat, update ADMIN_EMAIL / ADMIN_PASSWORD_HASH in .env (or your hosting secret settings), and restart HostNova. All existing owner sessions will be revoked if the email or password changes.</p></section>`;
return `<section class="surface mb20"><div class="card-header"><h3>My login and security</h3></div><p class="help">Change your sign-in details securely from inside HostNova. You must know your current password.</p>
 <form class="form" data-form="change-password"><div class="grid-two"><div class="field"><label>Current password</label><input class="input" type="password" autocomplete="current-password" name="current_password" required/></div><div class="field"><label>New password (at least 14 characters)</label><input class="input" type="password" minlength="14" autocomplete="new-password" name="new_password" required/></div></div><button class="btn btn-secondary" type="submit">Change my password</button></form>
 <form class="form mt20" data-form="change-email"><div class="grid-two"><div class="field"><label>Account email</label><input class="input" type="email" name="email" required value="${esc(state.user?.email||'')}"/></div><div class="field"><label>Current password to approve email change</label><input class="input" type="password" name="current_password" autocomplete="current-password" required/></div></div><button class="btn btn-secondary" type="submit">Update my email</button></form></section>`;}
// Admin Centre is split into focused sections rather than one very long page.
const ADMIN_TABS=[['overview','Overview'],['cpanel','cPanel & payments'],['banners','Advertising banners'],['domains','Domains'],['finance','Finance'],['users','Users'],['messages','Message Centre'],['settings','Settings']];
function adminPlanPrices(){const plans=state.admin?.plans||[];
 return `<section class="surface mb20"><div class="card-header"><div><h3>Bulletproof cPanel · package pricing</h3><p class="help">Exactly two public packages. USD per month only; changing prices never alters issued invoices.</p></div></div><div class="admin-plans">${plans.map(p=>`<form class="admin-plan" data-form="plan" data-id="${esc(p.id)}"><div class="name"><strong>${esc(p.name)}</strong><div class="help">${esc(p.subtitle)}</div></div><div class="field"><label>USD per month</label><input class="input" type="number" min="1" max="100000" step="0.01" name="month" value="${Number(p.price_month_cents/100).toFixed(2)}" required/></div><label><input type="checkbox" name="enabled" ${p.enabled?'checked':''}/> Public</label><button type="submit" class="btn btn-sm">Save price</button></form>`).join('')}</div><p class="help mt20">Bulletproof cPanel is initially $30/month, and Bulletproof cPanel with extra IP is initially $45/month. Pricing is saved securely to Neon.</p></section>`;
}
function adminPaymentControl(){const v=state.adminSettings||{};return `<section class="surface mb20"><div class="card-header"><h3>Direct cPanel payments</h3><span class="pill ${v.cpanel_payments_enabled?'active':'pending'}">${v.cpanel_payments_enabled?'ENABLED':'PAUSED'}</span></div>
 <p class="help">cPanel payments use your own crypto receiving addresses and <b>manual blockchain verification</b>, never NOWPayments. New invoices show addresses only when enabled.</p><div class="hn-setup-status"><span class="pill ${v.cpanel_environment_enabled?'active':'pending'}">Render environment: ${v.cpanel_environment_enabled?'ready':'ENABLE_DIRECT_CPANEL_PAYMENTS=true needed'}</span><span class="pill ${v.cpanel_wallets_ready?'active':'pending'}">Receiving wallet: ${v.cpanel_wallets_ready?'configured':'missing'}</span><span class="pill ${v.cpanel_security_ready?'active':'pending'}">Credential encryption: ${v.cpanel_security_ready?'ready':'missing'}</span></div>
 <form data-form="cpanel-payment-toggle" class="form mt20"><label class="hn-manual-checkbox"><input type="checkbox" name="enabled" ${v.cpanel_payments_enabled?'checked':''}/> Accept new direct cPanel payments</label><button type="submit" class="btn btn-sm">Save payment status</button></form><p class="notice mt20">For a checkout test, use a wallet you control and send a small, genuine transaction only after independently confirming the exact address, coin and network. HostNova does not auto-confirm payments or create cPanel accounts.</p></section>`;}
function adminBannerForms(){const banners=state.cfg?.banners||BANNER_SLIDES;
 const targets=[['go-hosting','cPanel hosting'],['domain-focus','Domain search'],['go-support','Support'],['go-billing','Billing']];
 return `<section class="surface mb20"><div class="card-header"><div><h3>Homepage & dashboard advertising banners</h3><p class="help">Edit the four slides independently, hide them when not needed, and control their button destinations. Changes appear on the public homepage without a redeploy.</p></div></div><div class="hn-admin-banner-list">${banners.map((b,i)=>`<form class="hn-admin-banner-form" data-form="admin-banner" data-index="${i}"><div class="card-header"><h4>Banner ${i+1}</h4><label><input type="checkbox" name="enabled" ${b.enabled?'checked':''}/> Show on website</label></div><div class="grid-two"><div class="field"><label>Small title</label><input class="input" name="eyebrow" value="${esc(b.eyebrow)}" maxlength="65" required/></div><div class="field"><label>Label / tag</label><input class="input" name="tag" value="${esc(b.tag)}" maxlength="40" required/></div><div class="field"><label>Main headline</label><input class="input" name="head" value="${esc(b.head)}" maxlength="68" required/></div><div class="field"><label>Highlighted headline</label><input class="input" name="accent" value="${esc(b.accent)}" maxlength="68" required/></div></div><div class="field"><label>Advertising description</label><textarea class="input" name="body" maxlength="320" rows="3" required>${esc(b.body)}</textarea></div><div class="grid-two"><div class="field"><label>Button label</label><input class="input" name="button" value="${esc(b.button)}" maxlength="48" required/></div><div class="field"><label>Button destination</label><select class="input" name="action">${targets.map(([value,label])=>`<option value="${value}" ${b.action===value?'selected':''}>${label}</option>`).join('')}</select></div></div><button class="btn btn-sm" type="submit">Save banner ${i+1}</button><p class="help">Current slide: ${esc(b.head)} · ${b.enabled?'Visible':'Hidden'}</p></form>`).join('')}</div></section>`;
}
function adminLegacyOrders(){const a=state.admin;
 return `<section class="surface mb20"><div class="card-header"><h3>Previous hosting orders</h3><span class="muted">Existing orders retained · ${a.orders.length}</span></div>${a.orders.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Domain</th><th>Received (Lagos)</th><th>Status</th><th>Action</th></tr></thead><tbody>${a.orders.map(o=>`<tr><td>${esc(o.customer_email)}</td><td>${esc(o.domain)}<small>${esc(o.plan_name)}</small></td><td>${adminEventTime(o.created_at,'Ordered')}</td><td>${pill(o.status)}</td><td>${o.status==='paid'?`<div class="table-actions">${o.provision_status==='pending'?`<button class="btn btn-sm" data-action="provision" data-id="${esc(o.id)}">Review setup</button>`:''}${o.provision_status==='needs_review'?`<button class="btn btn-sm" data-action="retry" data-id="${esc(o.id)}">Recheck</button>`:''}<button class="btn btn-secondary btn-sm" data-action="markactive" data-id="${esc(o.id)}">Existing WHM account</button></div>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No previous orders.</p>'}</section>`;}
function adminDomainRequests(){const requests=state.admin?.domain_requests||[];
 return `<section class="surface mb20"><div class="card-header"><h3>Domain enquiries</h3><span class="muted">${requests.length} requests</span></div>${requests.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Domain</th><th>Customer</th><th>Received (Lagos)</th><th>Status</th></tr></thead><tbody>${requests.map(r=>`<tr><td>${esc(r.domain)}</td><td>${esc(r.customer_email)}</td><td>${adminEventTime(r.created_at,'Received')}</td><td><select class="input" data-domainstatus="${esc(r.id)}">${['new','contacted','completed','closed'].map(v=>`<option value="${v}" ${r.status===v?'selected':''}>${v}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No enquiries yet.</p>'}</section>`;}
async function loadAdminActivity(){if(state.user?.role!=='admin')return;const out=await api('/admin/activity');state.adminActivity=out.activity||[];}
async function loadAdminUsers(){if(state.user?.role!=='admin')return;const q=state.adminUserSearch||'';state.adminUsers=await api('/admin/users?page='+state.adminUserPage+'&q='+encodeURIComponent(q));}
async function loadAdminMessages(){if(state.user?.role!=='admin')return;const r=await api('/admin/messages');state.adminMessages=r.messages;state.adminEmailReady=r.email_ready===true;}
async function loadInbox(){if(!state.user)return;state.inboxMessages=(await api('/my/messages')).messages;}
function adminUsersSection(){const list=state.adminUsers?.users||[],total=state.adminUsers?.total||0,page=state.adminUsers?.page||1;
 return `<section class="surface mb20"><div class="card-header"><div><h3>Registered customers</h3><p class="help">Search accounts, review purchases, support activity and take audited security actions. Account records and invoices are never deleted.</p></div><span class="muted">${total} found</span></div>
 <form class="form" data-form="admin-user-search"><div class="grid-two"><input class="input" name="q" maxlength="80" placeholder="Name, username or email" value="${esc(state.adminUserSearch)}"/><button class="btn btn-sm" type="submit">Search customers</button></div></form>
 ${list.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Registered</th><th>Activity</th><th>Status</th><th>Manage</th></tr></thead><tbody>${list.map(u=>`<tr><td><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small><small>@${esc(u.username||'—')} · ${esc(u.country||'')}</small></td><td>${adminEventTime(u.created_at,'Joined')}</td><td><small>${u.cpanel_orders} cPanel · ${u.domain_orders} domains · ${u.tickets} tickets</small><small>Last seen: ${adminTimeText(u.last_seen)}</small></td><td>${u.suspended_at?'<span class="pill pending">Suspended</span>':'<span class="pill active">Active</span>'}</td><td><button class="btn btn-sm btn-secondary" data-action="admin-view-customer" data-id="${esc(u.id)}">View</button><button class="btn btn-sm" data-action="admin-message-user" data-id="${esc(u.id)}">Message</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted mt20">No matching customers.</p>'}
 <div class="table-actions mt20"><button class="btn btn-ghost btn-sm" data-action="admin-users-page" data-page="${Math.max(1,page-1)}" ${page<=1?'disabled':''}>← Previous</button><span class="muted">Page ${page}</span><button class="btn btn-ghost btn-sm" data-action="admin-users-page" data-page="${page+1}" ${page*25>=total?'disabled':''}>Next →</button></div>
 </section>${state.selectedCustomer?customerDetailSection(state.selectedCustomer):''}`;
}
function customerDetailSection(detail){const u=detail.user||{},activity=detail.activity||{},wallet=detail.wallet||{},row=(title,items,describe)=>`<div class="surface mb20"><h4>${title}</h4>${items?.length?items.map(x=>`<div class="hn-message-row"><strong>${esc(describe(x))}</strong>${adminEventTime(x.created_at,'Recorded')}<small>${esc(x.status||x.action||'')}</small></div>`).join(''):'<p class="muted">No activity yet.</p>'}</div>`;
 return `<section class="surface mb20"><div class="card-header"><div><h3>${esc(u.name||'Customer')} — account record</h3><p class="help"><b>Email:</b> ${esc(u.email)} · <b>Username:</b> ${esc(u.username||'—')} · <b>Phone:</b> ${esc(u.phone||'—')}</p>
 <p class="help"><b>Country:</b> ${esc(u.country||'—')} (${esc(u.country_code||'—')}) · <b>Residential address:</b> ${esc(u.address||'—')}</p>
 <p class="help"><b>Address source:</b> ${u.address_verified?'Google place ID checked by HostNova':'Entered manually / historical record — not verified'} · <b>Place ID:</b> ${esc(u.address_place_id||'—')}</p>
 <p class="help">Passwords and authentication secrets are never available in the Admin Centre.</p><p class="help">Registered ${esc(adminTimeText(u.created_at))} · Email ${u.email_verified_at?'verified':'not verified'} · Balance ${fmt(wallet.balance_cents||0)}</p>${u.suspended_at?`<p class="notice">Suspended: ${esc(u.suspension_reason||'no reason entered')}</p>`:''}</div><button class="btn btn-ghost btn-sm" type="button" data-action="admin-close-customer">Close ✕</button></div><div class="table-actions"><button class="btn btn-sm" data-action="admin-message-user" data-id="${esc(u.id)}">Send message</button><button class="btn btn-secondary btn-sm" data-action="admin-user-signout" data-id="${esc(u.id)}">Sign out all devices</button><button class="btn btn-sm ${u.suspended_at?'':'btn-secondary'}" data-action="${u.suspended_at?'admin-user-restore':'admin-user-suspend'}" data-id="${esc(u.id)}">${u.suspended_at?'Restore account':'Suspend account'}</button></div></section>
 ${row('cPanel orders',activity.cpanel,x=>`${x.desired_name} · ${fmt(x.usd_cents)} · ${x.invoice_reference||'Invoice'}`)}
 ${row('Domain orders',activity.domains,x=>`${x.domain} · ${x.reference||'Order'} · Registrant: ${x.registrant?.name||'—'}, ${x.registrant?.email||'—'}, ${x.registrant?.phonenum||'—'}, ${x.registrant?.address1||'—'}, ${x.registrant?.city||'—'}, ${x.registrant?.country||'—'} · ${x.registrant_address_verified?'Google selected':'Manual address'}`)}
 ${row('Support tickets',activity.tickets,x=>x.subject)}
 ${row('Previous hosting orders',activity.legacy,x=>x.domain)}
 ${row('Administrator audit history',activity.audit,x=>`${x.action}${x.reason?' — '+x.reason:''}`)}`;
}
function adminMessageSection(){const users=state.adminUsers?.users||[],messages=state.adminMessages||[];
 return `<section class="surface mb20"><div class="card-header"><div><h3>Message Centre</h3><p class="help">Messages are saved in the customer’s HostNova inbox. Optionally email verified recipients using Resend. Email acceptance is tracked separately from actual inbox delivery.</p></div></div>
 <form class="form" data-form="admin-send-message"><div class="field"><label>Recipient group</label><select class="input" name="audience" id="hnMessageAudience"><option value="user">Specific customer</option><option value="all">All existing registered customers</option></select></div><div class="field" id="hnMessageRecipientBox"><label>Customer</label><select class="input" name="recipient_id" id="hnMessageRecipient"><option value="">Select customer...</option>${users.map(u=>`<option value="${esc(u.id)}">${esc(u.name)} — ${esc(u.email)}</option>`).join('')}</select><p class="help">Showing this page's customers. Or enter an exact registered email below.</p></div><div class="field" id="hnMessageRecipientEmailBox"><label>Find registered customer by email (optional; overrides selection)</label><input type="email" class="input" name="recipient_email" placeholder="customer@example.com" maxlength="254"/></div><div class="field"><label>Subject</label><input class="input" name="subject" required minlength="3" maxlength="120" placeholder="Important account update"/></div><div class="field"><label>Message</label><textarea class="input" name="body" required minlength="5" maxlength="4000" rows="5" placeholder="Type your message here..."></textarea></div><label class="hn-manual-checkbox"><input type="checkbox" name="send_email" ${state.adminEmailReady?'':'disabled'}/> Also email verified recipient(s) ${state.adminEmailReady?'through Resend':'(Resend not configured)'}</label><p class="help">Messages can be broadcast in-app to existing customers without sending email. Optional email is limited to 500 verified active customers, and is intended for account/service notices—not unsolicited promotions. For marketing emails, obtain opt-in consent and provide an unsubscribe option.</p><label class="hn-manual-checkbox"><input type="checkbox" name="confirm_send" required/> I confirm the recipient and message content.</label><button class="btn" type="submit">Send message →</button></form></section>
 ${state.adminBroadcastWarning?`<p class="notice" role="status">${esc(state.adminBroadcastWarning)}</p>`:''}<section class="surface mb20"><div class="card-header"><h3>Sent messages</h3><button type="button" class="btn btn-secondary btn-sm" data-action="admin-refresh-message-status">Refresh delivery statuses ↻</button><span class="muted">Last ${messages.length}</span></div>${messages.length?messages.map(m=>`<div class="hn-message-row"><strong>${esc(m.subject)}</strong>${adminEventTime(m.created_at,'Sent')}<small>${m.audience==='all'?'All registered users':esc(m.recipient_email||'Customer')}</small><p class="help">In-app: published · Email: ${Number(m.emails_total||0)?`${Number(m.emails_accepted||0)} accepted / ${Number(m.emails_total||0)} queued${Number(m.emails_failed||0)?` · ${m.emails_failed} failed`:''}`:'not requested'}</p><p>${esc(m.body)}</p>${Number(m.emails_failed||0)?`<button type="button" class="btn btn-secondary btn-sm" data-action="admin-retry-message-email" data-id="${esc(m.id)}">Retry failed email copies</button>`:''}</div>`).join(''):'<p class="muted">No messages yet.</p>'}</section>`;
}
function inboxPage(){const messages=state.inboxMessages||[];
 return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar('inbox')}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">HOSTNOVA / NOTIFICATIONS</span><h1>My messages</h1><p>Messages from HostNova Administration for your account.</p></div></div><section class="surface">${messages.length?messages.map(m=>`<article class="hn-message-row ${m.read_at?'':'hn-unread-message'}"><div class="card-header"><h3>${esc(m.subject)}</h3>${m.read_at?'<span class="pill active">Read</span>':'<span class="pill pending">Unread</span>'}</div><small>${date(m.created_at)} · ${m.audience==='all'?'Announcement':'Direct message'}</small><p style="white-space:pre-wrap">${esc(m.body)}</p>${!m.read_at?`<button class="btn btn-sm btn-secondary" data-action="message-mark-read" data-id="${esc(m.id)}">Mark as read</button>`:''}</article>`).join(''):'<p class="muted">No messages yet.</p>'}</section></div></div></main>`;
}
function adminActivitySection(){
 const entries=state.adminActivity;
 const labels={support_new:'✉ New support ticket',cpanel_order:'▣ New cPanel order',cpanel_payment:'✓ cPanel payment verified',cpanel_active:'▣ cPanel activated',domain_order:'◎ New domain invoice',domain_registered:'✓ Domain registered',domain_enquiry:'◎ Domain enquiry',customer_joined:'♙ Customer registered'};
 const target={support_new:'support',cpanel_order:'cpanel',cpanel_payment:'cpanel',cpanel_active:'cpanel',domain_order:'domains',domain_registered:'domains',domain_enquiry:'domains',customer_joined:'users'};
 return `<section class="surface mb20 hn-admin-activity"><div class="card-header"><div><h3>Recent customer activity</h3><p class="help">Support, orders and account activity with exact arrival times · Africa/Lagos (WAT). Newest events first.</p><p class="hn-admin-current-time">Local time now: <time data-hn-admin-clock aria-live="off">${esc(adminTimeText(new Date()))}</time></p></div><button type="button" class="btn btn-secondary btn-sm" data-action="admin-refresh-activity">↻ Refresh</button></div>${!entries?'<p class="muted">Activity is loading. Try Refresh if it does not appear.</p>':entries.length?`<div class="hn-admin-activity-list">${entries.map(e=>`<article class="hn-admin-activity-row"><span class="hn-admin-activity-symbol">${esc((labels[e.kind]||'◈ Activity').split(' ')[0])}</span><div><strong>${esc((labels[e.kind]||'Activity').replace(/^[^ ]+ /,''))}</strong><small>${esc(e.details||'')} · ${esc(e.customer_email||'')}</small>${adminEventTime(e.occurred_at,'Received')}</div><button type="button" class="btn btn-ghost btn-sm" data-action="admin-activity-open" data-tab="${esc(target[e.kind]||'overview')}">View →</button></article>`).join('')}</div>`:'<p class="muted">No customer activity recorded yet.</p>'}</section>`;
}
function adminPanel(){if(!state.user||state.user.role!=='admin')return `<main class="inner-page"><div class="container"><h2>Admin access required</h2><a href="#/login">Sign in</a></div></main>`;
 const a=state.admin;if(!a)return `<main class="inner-page"><div class="container">Loading HostNova administration…</div></main>`;
 const tab=ADMIN_TABS.some(([id])=>id===state.adminTab)?state.adminTab:'overview';
 const tabs=`<nav class="hn-admin-tabs" aria-label="Admin sections">${ADMIN_TABS.map(([id,title])=>`<button type="button" class="hn-admin-tab ${tab===id?'active':''}" data-action="admin-tab" data-tab="${id}" aria-current="${tab===id?'page':'false'}">${esc(title)}</button>`).join('')}</nav>`;
 let main='';
 if(tab==='overview')main=`${adminActivitySection()}<div class="stats"><div class="stat"><small>Customers</small><strong>${a.customers}</strong></div><div class="stat"><small>Previous hosting orders</small><strong>${a.orders.length}</strong></div><div class="stat"><small>New cPanel orders</small><strong>${state.manualAdmin?.orders?.length||0}</strong></div><div class="stat"><small>Support tickets</small><strong>${a.open_tickets||0}</strong></div></div><div class="hn-admin-overview-grid"><button data-action="admin-tab" data-tab="cpanel" class="surface hn-admin-quick"><strong>▣ cPanel & payments</strong><span>Review orders, edit monthly prices, activate paid accounts →</span></button><button data-action="admin-tab" data-tab="banners" class="surface hn-admin-quick"><strong>✦ Advertising</strong><span>Update the homepage and rotating banners →</span></button><button data-action="admin-tab" data-tab="domains" class="surface hn-admin-quick"><strong>◎ Domains</strong><span>Dynadot diagnostics, purchases and enquiries →</span></button><a href="#/support" class="surface hn-admin-quick"><strong>✉ Support inbox</strong><span>See enquiries and respond to customers →</span></a><button data-action="admin-tab" data-tab="users" class="surface hn-admin-quick"><strong>♙ Registered customers</strong><span>Review customer accounts, orders and account activity →</span></button><button data-action="admin-tab" data-tab="messages" class="surface hn-admin-quick"><strong>✉ Message Centre</strong><span>Send announcements or a direct customer message →</span></button></div><div class="surface mb20"><div class="card-header"><h3>🔔 Telegram activity alerts</h3><span class="pill ${a.telegram_admin?.enabled&&a.telegram_admin?.configured?'active':'pending'}">${a.telegram_admin?.enabled&&a.telegram_admin?.configured?'Configured':'Needs setup'}</span></div><p class="help">Receive private alerts for new support tickets and customer replies, domain enquiries, unpaid domain invoices, verified domain payments, registration status and newly verified customer accounts. Existing cPanel alerts remain available. No passwords, private wallet details or message bodies are sent.</p><button class="btn btn-secondary btn-sm" type="button" data-action="admin-test-activity-telegram" ${a.telegram_admin?.enabled&&a.telegram_admin?.configured?'':'disabled'}>🔔 Send test activity alert</button>${a.telegram_admin?.configured?'':'<p class="help">Set MANUAL_CPANEL_TELEGRAM_BOT_TOKEN and MANUAL_CPANEL_TELEGRAM_CHAT_ID in Render and start the bot in a private Telegram chat.</p>'}<p class="help">Telegram is an additional alert channel. Admin Centre remains the source of truth for all payments and customer activities. Interactive Telegram support commands are optional and require separate authorisation.</p></div><div class="surface mb20"><h3>Readiness</h3><div class="hn-setup-status">${Object.entries(state.launchReadiness?.checks||{}).map(([k,v])=>`<span class="pill ${v?'active':'pending'}">${esc(k.replaceAll('_',' '))}: ${v?'ready':'needs setup'}</span>`).join('')}</div><p class="help mt20">Configured does not mean a live provider transaction has passed. Verify receiving wallet settings and test the full invoice, payment and activation flow.</p></div>`;
 if(tab==='cpanel')main=manualCpanelAdmin()+adminPlanPrices()+adminPaymentControl()+adminDirectWalletSection()+adminLegacyOrders();
 if(tab==='banners')main=adminBannerForms();
 if(tab==='domains')main=domainSetupChecklist()+providerBalanceSection()+adminDomainPaymentSettings()+adminDynadotSection()+adminDomainRequests();
 if(tab==='finance')main=providerBalanceSection()+adminFinanceSection()+`<section class="surface mb20"><h3>Account credit oversight</h3><p>Unused customer credit: <strong>${fmt(a.wallet_summary?.outstanding_cents||0)}</strong></p><p class="help">${a.wallet_summary?.needs_review||0} top-up requests need manual review.</p><a class="btn btn-secondary mt20" href="#/adminwallet">Open admin wallet →</a></section>`;
 if(tab==='users')main=adminUsersSection();
 if(tab==='messages')main=adminMessageSection();
 if(tab==='settings')main=businessSettingsSection()+accountSettingsSection();
 return `<main class="inner-page hn-client-page"><div class="container app-grid">${sidebar('admin')}<div class="hn-client-main"><div class="hn-page-heading"><div><span class="hn-kicker">HOSTNOVA / ADMINISTRATION</span><h1>Admin Centre</h1><p>Manage services in clearly organised sections. Each section opens from the top.</p><p class="hn-admin-current-time">Local date & time (Lagos): <time data-hn-admin-clock aria-live="off">${esc(adminTimeText(new Date()))}</time></p></div></div>${tabs}<div class="hn-admin-tab-content" id="hn-admin-content">${main}</div></div></div></main>`;
}
function render(){const r=route();let content;
 if(adminPortalMode && !state.user && !state.loginOtpPending){
   document.body.classList.add('hn-admin-portal');
   $('#app').innerHTML=adminGuestHeader()+authPage('login');
   document.title='Administrator Login — HostNova';return;
 }
 if(state.loginOtpPending){document.body.classList.toggle('hn-admin-portal',adminPortalMode);$('#app').innerHTML=adminPortalMode?adminGuestHeader()+loginOtpPage():nav()+loginOtpPage()+footer();document.title='Confirm Login — HostNova';return;}
 // UI route gate supplements the server's cookie/session and admin-role checks.
 if((PRIVATE_PAGES.has(r)&&!state.user) || (ADMIN_PAGES.has(r)&&state.user?.role!=='admin')){
   content=state.user?`<main class="inner-page"><div class="container"><h2>Administrator access required</h2><p>This page requires a HostNova administrator account.</p><a class="btn" href="#/dashboard">Return to dashboard</a></div></main>`:authPage('login');
   $('#app').innerHTML=nav()+content+footer();return;
 }
 if(verificationRequired() && VERIFY_FIRST_PAGES.has(r)){
   $('#app').innerHTML=nav()+verifyEmailPage()+footer();return;
 }
 if(r==='payment')content=paymentPage();else if(r==='home')content=home();else if(r==='login'||r==='register')content=state.user?signedInAccessPage(r):authPage(r);else if(r==='verify-email')content=verifyEmailPage();else if(r==='reset-password')content=resetPasswordPage();else if(r==='login-verify')content=loginOtpPage();else if(r==='account')content=`<main class="inner-page"><div class="container app-grid">${sidebar('account')}<div>${accountSettingsSection()}</div></div></main>`;else if(r==='checkout')content=checkout();else if(r==='cart-checkout')content=cartCheckout();else if(r==='dashboard')content=dashboard();else if(r==='hosting')content=hostingPage();else if(r==='domains')content=domains();else if(r==='billing')content=billingPage();else if(r==='wallet')content=walletPage();else if(r==='support')content=supportPage();else if(r==='inbox')content=inboxPage();else if(r==='admin')content=adminPanel();else if(r==='adminwallet')content=adminWalletPage();else content=home();
 document.body.classList.toggle('hn-admin-portal',adminPortalMode);
 $('#app').innerHTML=adminPortalMode?(adminNav()+content):(nav()+content+footer()+(state.user&&!['home','login','register','verify-email','reset-password','account'].includes(r)?cartWidgets():''));
 document.title=adminPortalMode?`HostNova Admin Centre — ${r==='admin'?'Overview':r.replaceAll('-',' ')}`:`${brand()} — ${r==='home'?'Hosting for what comes next':r[0].toUpperCase()+r.slice(1)}`;
 if(['register','cart-checkout'].includes(r))void mountGoogleAddressWidgets();
}
async function loadOrders(){if(!state.user)return;const result=await api('/orders');state.orders=result.orders;}
async function loadWallet(){if(!state.user)return;state.wallet=await api('/wallet');}
async function loadBilling(){if(!state.user)return;const result=await api('/billing/payments');state.payments=result.payments;}
async function loadTickets(){if(!state.user)return;const result=await api('/tickets');state.tickets=result.tickets;}
async function loadOwnedDomains(){if(!state.user)return;const r=await api('/domains/owned');state.ownedDomains=r.domains;}
async function loadRequests(){if(!state.user)return;const result=await api('/domains/requests');state.requests=result.requests;}
async function loadManualCustomer(){if(!state.user)return;const [cfg,orders]=await Promise.all([api('/manual-cpanel/config'),api('/manual-cpanel/orders')]);state.manualConfig=cfg;state.manualOrders=orders.orders;state.manualOrdersLoaded=true;}
async function loadManualAdmin(){if(state.user?.role!=='admin')return;state.manualAdmin=await api('/admin/manual-cpanel/overview');}
async function loadAdmin(){if(state.user?.role!=='admin')return;const [overview,settings,readiness]=await Promise.all([api('/admin/overview'),api('/admin/settings'),api('/admin/launch-readiness')]);state.admin=overview;state.adminSettings=settings;state.launchReadiness=readiness;}
function syncPaidOrInvoicedDomainsFromCart(){
 if(!state.user||!state.cart?.domains?.length)return;
 // Browser selections are not the invoice ledger. A real invoice owns its domain;
 // don't leave a duplicate selectable item in the cart after payment or checkout.
 const inOrders=new Set((state.domainOrders||[]).filter(o=>
   ['awaiting_payment','paid','registering','registered','needs_review'].includes(o.status)
 ).map(o=>String(o.domain).toLowerCase()));
 const old=state.cart.domains.length;
 state.cart.domains=state.cart.domains.filter(d=>!inOrders.has(String(d).toLowerCase()));
 if(old!==state.cart.domains.length)persistCart();
}
async function loadDomainOrders(){if(state.user){state.domainOrders=(await api('/domain-orders')).orders;syncPaidOrInvoicedDomainsFromCart();}}
async function refreshCartDomainQuotes(){
 if(!state.user||!state.cart?.domains?.length||!state.cfg?.setup?.domains)return;
 // Rehydrate prices from Dynadot after login, browser refresh or a returning cart.
 // Do not invent a $0 price when the old in-memory search data has disappeared.
 const domains=state.cart.domains.filter(d=>state.domainQuotes[d]?.price_usd_cents==null).slice(0,3);
 if(!domains.length)return;
 for(const domain of domains){
  try{const quote=await api('/domains/check?domain='+encodeURIComponent(domain));state.domainQuotes[domain]=quote;}
  catch(e){state.domainQuotes[domain]={availability:'unknown',price_usd_cents:null,notice:e.message};}
 }
}
let providerBalanceFetch=null,providerBalanceLastAttempt=0;
async function loadProviderBalances({force=false}={}){
 if(state.user?.role!=='admin')return;
 if(providerBalanceFetch)return providerBalanceFetch;
 if(!force && Date.now()-providerBalanceLastAttempt<60000)return;
 providerBalanceLastAttempt=Date.now();
 providerBalanceFetch=api('/admin/provider-balances').then(result=>{state.providerBalances=result;
   if(['admin','adminwallet'].includes(route()) && state.user?.role==='admin')render();
 }).catch(()=>{state.providerBalances={dynadot:{available:false,error:'Refresh failed'},nowpayments:{available:false,error:'Refresh failed'},note:'Provider API unavailable.'};
   if(['admin','adminwallet'].includes(route()))render();
 }).finally(()=>{providerBalanceFetch=null;});
 return providerBalanceFetch;
}
async function loadFinanceSummary(){if(state.user?.role==='admin')state.financeSummary=await api('/admin/finance/summary');}
async function loadAdminFinance(){if(state.user?.role==='admin'){
 const request=Promise.all([api('/admin/revenue'),api('/admin/domain-orders')]);
 void loadProviderBalances(); // read-only provider calls never block primary admin navigation
 const [r,d]=await request;state.adminRevenue=r;state.adminDomains=d.orders;
}}
// Fetch independent page resources together. Previously a typical dashboard
// waited for four network round-trips IN SEQUENCE, while admin waited for six.
// Request errors are isolated so one temporarily unavailable endpoint does not
// prevent all other page sections from updating.
let activeNavigationFetchId=0;
async function refreshPage({navigation=false}={}){
 const fetchId=navigation?++activeNavigationFetchId:activeNavigationFetchId;
 if(state.loginOtpPending){render();return;}
 const requestedRoute=route(),tasks=[];
 const add=(fn)=>tasks.push(Promise.resolve().then(fn));
 if(requestedRoute==='payment'){
   const ref=new URLSearchParams((location.hash.split('?')[1]||'')).get('ref');
   if(ref)add(async()=>{state.currentPayment=(await api('/payments/'+encodeURIComponent(ref))).payment;});
 }
 if(['dashboard','hosting','cart-checkout'].includes(requestedRoute))add(loadOrders);
 if(requestedRoute==='dashboard' && state.user?.role==='customer')add(loadInbox);
 if(state.user?.role!=='admin' && state.user &&
   (['dashboard','hosting','cart-checkout','billing','domains'].includes(requestedRoute) || (!navigation && !state.manualOrdersLoaded)))
   add(loadManualCustomer);
 if(['dashboard','wallet','hosting'].includes(requestedRoute))add(loadWallet);
 if(['dashboard','domains','cart-checkout'].includes(requestedRoute))add(loadOwnedDomains);
 if(['domains','cart-checkout'].includes(requestedRoute))add(loadRequests);
 if(['domains','dashboard','cart-checkout'].includes(requestedRoute))add(loadDomainOrders);
 if(requestedRoute==='cart-checkout')add(refreshCartDomainQuotes);
 if(requestedRoute==='billing')add(loadBilling);
 if(['inbox','dashboard'].includes(requestedRoute))add(loadInbox);
 if(requestedRoute==='support'){
   add(loadTickets);
   if(state.user?.role!=='admin')add(loadOrders);
 }
 if(requestedRoute==='admin'){
   if(state.adminTab==='overview')add(loadAdminActivity);
   if(state.adminTab==='users')add(loadAdminUsers);
   if(state.adminTab==='messages')add(loadAdminMessages);
   add(loadManualAdmin);
   add(loadAdmin);
   add(loadAdminFinance);
   if(state.adminTab==='finance')add(loadFinanceSummary);
 }
 if(requestedRoute==='adminwallet'){
   add(loadManualAdmin);
   add(loadAdminFinance);
   add(loadFinanceSummary);
 }
 if(!tasks.length){if(navigation)document.body.classList.remove('hn-fetching');else render();return;}
 if(navigation)document.body.classList.add('hn-fetching');
 const results=await Promise.allSettled(tasks);
 if(requestedRoute!==route() || (navigation && fetchId!==activeNavigationFetchId))return; // Never repaint an old route.
 if(navigation)document.body.classList.remove('hn-fetching');
 if(state.logoutInProgress)return;
 const failures=results.filter(r=>r.status==='rejected').map(r=>r.reason);
 const realFailure=failures.find(e=>!['SESSION_EXPIRED','AUTH_REQUIRED','LOGIN_OTP_REQUIRED'].includes(e?.code));
 if(realFailure && state.user && !state.loginOtpPending)
   toast(realFailure.message||'Could not update the page. Please retry.',true);
 // On slow networks a visitor may begin typing while data loads. Do not
 // replace an active form and discard their in-progress input.
 if(navigation && document.activeElement?.matches('input,textarea,select') && document.activeElement.closest('form'))return;
 render();
}

function modal(title,body,handler,{submitText='Confirm'}={}){const el=$('#modal');el.innerHTML=`<form class="form" id="modalForm"><h3>${esc(title)}</h3>${body}<div class="modal-buttons"><button type="button" class="btn btn-ghost" id="modalCancel">Cancel</button><button type="submit" class="btn btn-sm">${esc(submitText)}</button></div></form>`;el.showModal();$('#modalCancel').onclick=()=>el.close();$('#modalForm').onsubmit=async(e)=>{e.preventDefault();const btn=el.querySelector('[type=submit]');btn.disabled=true;try{await handler(new FormData(e.target));el.close();await refreshPage();}catch(err){toast(err.message,true);btn.disabled=false;}};}
// A fresh invoice immediately opens a hosted QR / wallet payment dialog.
// Clicking Done only reports a real blockchain transaction, never marks it paid.
function openCpanelPaymentPopup(order){
 if(!order||!order.wallet_address||order.invoice_state!=='ready')throw new Error('This invoice has no payment instructions yet.');
 const alreadyReported=order.provider_status==='customer_reported_payment';
 const readableNetwork={BTC:'Bitcoin network (BTC)',ETH:'Ethereum mainnet (ETH)',LTC:'Litecoin network (LTC)',USDT_TRC20:'TRON network (USDT TRC20)',USDT_ERC20:'Ethereum network (USDT ERC20)'}[order.network]||order.network;
 const qrUrl='/api/manual-cpanel/orders/'+encodeURIComponent(order.id)+'/qr.svg';
 const body=`<div class="hn-payment-pop">
   <p class="hn-invoice-number">Invoice <b>${esc(order.invoice_reference||order.id)}</b> · ${esc(order.desired_name)}</p>
   <div class="hn-payment-amount"><small>Total monthly invoice</small><strong>${fmt(order.usd_cents)} USD</strong><span>Pay using ${esc(readableNetwork)}</span></div>
   <div class="hn-payment-qr-row"><div class="hn-payment-qr"><img src="${esc(qrUrl)}" alt="QR code with HostNova receiving wallet address" width="216" height="216" loading="eager"/></div><div class="hn-payment-wallet"><span class="hn-payment-label">RECEIVING WALLET ADDRESS</span><div class="hn-payment-address" id="hnCpanelWalletAddress">${esc(order.wallet_address)}</div><button type="button" class="btn btn-secondary btn-sm" id="hnCopyCpanelWallet">Copy wallet address</button><span class="hn-payment-label mt20">NETWORK · ${esc(readableNetwork)}</span>${order.payin_extra_id?`<p>Required memo/tag: <strong>${esc(order.payin_extra_id)}</strong></p>`:''}</div></div>
   <p class="hn-payment-caution">Scan the QR code or copy the address. The QR contains the wallet <b>address only</b>, not an automatically calculated coin amount. Confirm the correct cryptocurrency amount and network before sending. Wrong-network transfers can be lost.</p>
   ${alreadyReported?`<div class="notice good">✓ Transaction submitted successfully. Your cPanel order is <strong>Pending payment review</strong>. HostNova will check the blockchain payment before provisioning the account.</div>`:
   `<div class="field"><label for="hnCpanelTxHash">After paying, enter the blockchain transaction ID / hash</label><input class="input" id="hnCpanelTxHash" name="tx_hash" required minlength="32" maxlength="120" autocomplete="off" placeholder="Paste the transaction ID from your wallet"/></div><label class="hn-manual-checkbox"><input type="checkbox" name="confirmed" required/> I have sent the payment to this exact address on the network shown above.</label><p class="help">Click <b>Done — I've paid</b> only after sending a real transaction. Your submission will be recorded, but payment is confirmed only after admin blockchain verification.</p>`}
   </div>`;
 modal('HostNova cPanel payment',body,async fd=>{
   if(alreadyReported)return;
   if(!fd.has('confirmed'))throw new Error('Confirm you have completed the payment on the correct network.');
   const proof=String(fd.get('tx_hash')||'').trim();
   if(!/^[0-9a-zA-Z]{32,120}$/.test(proof))throw new Error('Enter the complete blockchain transaction ID.');
   await api('/manual-cpanel/orders/'+encodeURIComponent(order.id)+'/payment-sent',{method:'POST',body:json({tx_hash:proof})});
   await loadManualCustomer();
   toast('Transaction submitted successfully! Your cPanel service is Pending payment review until the admin verifies it.');
 },{submitText:alreadyReported?'Close':'Done — I have paid'});
 const copy=$('#hnCopyCpanelWallet');
 copy?.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(order.wallet_address);copy.textContent='Copied ✓';}
  catch{const a=$('#hnCpanelWalletAddress');const selection=window.getSelection();const range=document.createRange();range.selectNodeContents(a);selection.removeAllRanges();selection.addRange(range);toast('Address selected. Copy it from the selection.');}
 });
}
function postSignInDestination(user,requested){
 if(user?.role==='admin')return 'admin';
 if(verificationRequired(user))return 'verify-email';
 const allowed=new Set(['dashboard','domains','hosting','wallet','billing','support','account','cart-checkout','checkout']);
 return allowed.has(requested)?requested:'dashboard';
}
async function afterLogin(user,{newAccount=false,loginOtpRequired=false,codeReused=false,resendAfterSeconds=60}={}){
  state.returnTo=null;restoreCart();
  if(!newAccount && !user.email_verified_at){state.user=user;state.loginOtpPending=false;go('verify-email');await refreshPage();
    try{await api('/auth/email/send',{method:'POST',body:'{}'});toast('We sent your account confirmation code.');}catch(e){toast(e.message,true);}return;}
  if(newAccount){state.user=user;state.loginOtpPending=false;go('verify-email');await refreshPage();
    try{await api('/auth/email/send',{method:'POST',body:'{}'});toast('Account created. We sent your email confirmation code.');}
    catch(e){toast('Account created successfully, but the verification email could not be sent: '+e.message+' Use Send / resend a six-digit code on this page.',true);}return;}
  // Every existing customer's login, including admins and same-device logins, requires OTP.
  authGeneration++;state.user=null;state.pendingLoginEmail=user.email;state.loginOtpPending=true;
  state.otpResendAvailableAt=Date.now()+Math.max(0,resendAfterSeconds)*1000;
  go('login-verify');render();
  toast(codeReused?'Use the existing code in your inbox.':'We sent one login code to '+user.email+'.');
}
async function completeLoginOtp(){
  const me=await api('/auth/me');
  if(me.login_otp_required)throw new Error('Your login code has not been verified.');
  authGeneration++;state.loginOtpPending=false;state.pendingLoginEmail=null;state.user=me.user;
  state.otpResendAvailableAt=0;state.otpResendInFlight=false;
  startIdleTimer(me.user,me.last_activity_at);restoreCart();
  if(me.user.role==='admin'){
    if(adminPortalMode){go('admin');toast('Welcome back!');return;}
    window.location.replace('/admin');return;
  }
  go('dashboard');toast('Welcome back!');
}
function setRegistrationStep(form,step){
  const next=Math.max(1,Math.min(3,Number(step)||1));
  form.dataset.step=String(next);
  form.querySelectorAll('[data-register-step]').forEach(el=>{el.hidden=el.dataset.registerStep!==String(next);});
  document.querySelectorAll('[data-step-dot]').forEach(el=>el.classList.toggle('current',el.dataset.stepDot===String(next)));
  form.querySelector('[data-action="register-back"]').hidden=next===1;
  form.querySelector('[data-action="register-next"]').hidden=next===3;
  form.querySelector('[type="submit"]').hidden=next!==3;
}
function registrationFieldError(form,message){
  const el=form?.querySelector('.hn-register-feedback');
  if(el){el.textContent=String(message||'Please check your details.');el.hidden=false;el.scrollIntoView?.({block:'nearest'});}
}
function validateRegistrationForm(form){
  // Validate ALL steps, even hidden ones; a mobile browser's FormData or auto
  // fill can leave a prior step incomplete despite Continue being pressed.
  for(const step of [1,2,3]){
    for(const input of form.querySelectorAll(`[data-register-step="${step}"] input, [data-register-step="${step}"] textarea, [data-register-step="${step}"] select`)){
      if(!input.checkValidity()){
        setRegistrationStep(form,step);
        registrationFieldError(form,'Please complete this field correctly: '+(input.name||'registration detail')+'.');
        input.reportValidity();input.focus?.();
        return false;
      }
    }
  }
  const fd=new FormData(form);
  if(String(fd.get('password')||'')!==String(fd.get('password_confirm')||'')){
    setRegistrationStep(form,3);registrationFieldError(form,'Your passwords do not match.');return false;
  }
  if(!/^[+0-9 ()-]{7,22}$/.test(String(fd.get('phone')||'').trim())){
    setRegistrationStep(form,1);registrationFieldError(form,'Enter a phone number using digits, spaces, + or hyphens.');return false;
  }
  return true;
}
const submittingForms=new WeakSet();
let authFormInProgress=false;
async function handleForm(e){const f=e.target;if(!f?.dataset?.form)return;e.preventDefault();
 const isAuthForm=['login','login-otp','register'].includes(f.dataset.form);
 if(submittingForms.has(f) || (isAuthForm && authFormInProgress))return;
 if(isAuthForm)authFormInProgress=true;
 submittingForms.add(f);
 const data=Object.fromEntries(new FormData(f));const submit=f.querySelector('[type=submit]');if(submit)submit.disabled=true;
try{
 if(f.dataset.form==='login-otp'){
   await api('/auth/login/verify',{method:'POST',body:json({code:String(data.code||'').trim()})});
   await completeLoginOtp();return;
 }
 if(f.dataset.form==='forgot-password'){
   const out=await api('/auth/forgot-password',{method:'POST',body:json({email:data.email})});toast(out.message);passwordResetDialog(data.email);return;}
 if(f.dataset.form==='email-send'){if(offlinePreview)throw new Error('Sign in to the live website.');const out=await api('/auth/email/send',{method:'POST',body:'{}'});toast(out.message);return;}
 if(f.dataset.form==='email-verify'){const out=await api('/auth/email/verify',{method:'POST',body:json({code:String(data.code||'')})});const r=await api('/auth/me');state.user=r.user;startIdleTimer(r.user);toast(out.message);go('dashboard');await refreshPage();return;}
 if(f.dataset.form==='login'||f.dataset.form==='register'){
   if(offlinePreview)throw new Error('This is a design preview. Start the live website to register or sign in.');
   if(f.dataset.form==='register' && Number(f.dataset.step||1)!==3)throw new Error('Complete all three registration steps.');
   if(f.dataset.form==='register' && !validateRegistrationForm(f))return;
   const body=f.dataset.form==='register'?{
     name:data.name,username:data.username,email:data.email,phone:data.phone,
     country:data.country,address:data.address,address_place_id:data.address_place_id,password:data.password
   }:{email:data.email,password:data.password};
   if(f.dataset.form==='login')authGeneration++;
   const out=await api('/auth/'+f.dataset.form,{method:'POST',body:json(body)});
   await afterLogin(out.user,{newAccount:f.dataset.form==='register',loginOtpRequired:out.login_otp_required,
     codeReused:!!out.login_otp_reused,resendAfterSeconds:out.login_otp_resend_after_seconds??60});return;
 }
 if(f.dataset.form==='domain-payment-settings'){
   const ids=[...f.querySelectorAll('input[name="coin"]:checked')].map(x=>x.value);
   if(!ids.length)throw new Error('Choose at least one cryptocurrency/network.');
   if(data.enabled && !window.confirm('Enable LIVE domain invoices? First fund Dynadot credit and confirm the selected gateway’s merchant setup. With ENABLE_DOMAIN_LIVE_REGISTRATION=true, verified paid orders are automatically sent to Dynadot for charged registration.'))return;
   const out=await api('/admin/domain-checkout',{method:'PATCH',body:json({coins:ids,enabled:!!data.enabled,registrar_issue_resolved:!!data.registrar_issue_resolved})});
   // A successful database save must show SUCCESS immediately. Previously, an
   // unrelated finance/readiness refresh failure displayed a red error and
   // left the checkout switch looking OFF even though it had been saved ON.
   state.adminSettings={...state.adminSettings,domain_checkout_enabled:out.enabled,domain_payment_coins:out.coins};
   if(state.launchReadiness)state.launchReadiness={...state.launchReadiness,domain_checkout_admin_enabled:out.enabled};
   render();toast(out.message);
   await Promise.allSettled([loadAdmin(),loadAdminFinance(),api('/public').then(v=>{state.cfg=v;})]);
   render();return;
 }
 if(f.dataset.form==='domain-purchase'){
   if(!state.cfg?.domain_payment_methods?.length)throw new Error('Domain payments are currently unavailable. Please contact HostNova support.');
   // Availability/price shown in the cart is only a guide; do a fresh exact
   // check before POST so an unavailable or premium name cannot be invoiced.
   const q=await api('/domains/check?domain='+encodeURIComponent(data.domain));
   state.domainQuotes[data.domain]=q;
   if(q.environment!=='live'||q.availability!=='available'||q.purchase_available===false||q.premium||!Number.isInteger(q.price_usd_cents)||q.price_usd_cents<100)
     throw new Error(q.purchase_notice||'Dynadot could not confirm a live purchasable price for this domain. Change domain or refresh the quote.');
   if(!state.user?.email_verified_at){go('verify-email');toast('Please verify your email before making a domain purchase.',true);return;}
   const registrant={name:data.reg_name,email:data.reg_email,phonecc:data.reg_phonecc,phonenum:data.reg_phonenum,
     country:String(data.reg_country||'').toUpperCase(),state:data.reg_state,city:data.reg_city,zip:data.reg_zip,address1:data.reg_address1,address_place_id:data.reg_address1_place_id};
   const result=await api('/domain-orders',{method:'POST',body:json({domain:data.domain,coin:data.coin,registrant,agree:!!data.agree})});
   state.cart.domains=state.cart.domains.filter(x=>x!==data.domain);persistCart();await loadDomainOrders();
   go('domains');render();openDomainInvoicePopup(result.order);toast(result.reused?'Existing unpaid invoice restored. Do not pay a second invoice.':'Secure domain invoice created. Use the hosted payment link or your saved invoice to pay.');return;
 }
 if(f.dataset.form==='admin-user-search'){
   state.adminUserSearch=String(data.q||'').trim().slice(0,80);state.adminUserPage=1;state.selectedCustomer=null;await loadAdminUsers();render();return;
 }
 if(f.dataset.form==='admin-send-message'){
   if(!data.confirm_send)throw new Error('Confirm the message before sending.');
   if(data.audience==='user'&&!data.recipient_id&&!data.recipient_email)throw new Error('Select one customer or enter their registered email.');
   const out=await api('/admin/messages',{method:'POST',body:json({audience:data.audience,recipient_id:data.recipient_id,recipient_email:data.recipient_email,subject:data.subject,body:data.body,send_email:!!data.send_email})});
   // The POST has succeeded: a later inbox-history refresh failure must NEVER
   // make an administrator believe sending failed and resend a duplicate.
   let refreshFailed=false;
   try{await loadAdminMessages();}catch(e){refreshFailed=true;console.warn('Message list refresh unavailable',e.code||e.status||'UNKNOWN');}
   state.adminBroadcastWarning=out.email_queue_warning?out.message:'';
   render();toast(out.message+(refreshFailed?' Message is saved, but the history list did not refresh. Please reload later.':''));return;
 }
 if(f.dataset.form==='provider-balance-threshold'){
   await api('/admin/provider-balance-settings',{method:'PATCH',body:json({low_balance_usd:Number(data.low_balance_usd)})});
   state.providerBalances=await api('/admin/provider-balances');render();toast('Dynadot credit alert saved.');return;
 }
 if(f.dataset.form==='dynadot-test'){
   state.dynadotTest=await api('/admin/dynadot/diagnostics?domain='+encodeURIComponent(data.domain));render();return;
 }
 if(f.dataset.form==='cpanel-wallet'){
   await api('/admin/manual-cpanel/wallet',{method:'POST',body:json({network:data.network,wallet_address:data.wallet_address,enabled:!!data.enabled})});
   await Promise.all([loadManualAdmin(),loadAdmin()]);render();toast('Direct cPanel receiving address saved.');return;
 }
 if(f.dataset.form==='cpanel-payment-confirm'){
   await api('/admin/manual-cpanel/orders/'+encodeURIComponent(f.dataset.id)+'/confirm-direct-payment',
       {method:'POST',body:json({transaction_reference:data.transaction_reference,verified_on_chain:!!data.verified})});
   await loadManualAdmin();render();toast('Payment independently verified. Service is Pending activation.');return;
 }
 if(f.dataset.form==='cpanel-payment-reject'){
   await api('/admin/manual-cpanel/orders/'+encodeURIComponent(f.dataset.id)+'/reject-payment-proof',
       {method:'POST',body:json({reason:data.reason})});
   await loadManualAdmin();render();toast('Proof returned. Customer can submit the correct transaction ID.');return;
 }
 if(f.dataset.form==='wallet-topup'){
   if(!data.accept_terms)throw new Error('Accept the non-transferable service-credit terms first.');
   const result=await api('/wallet/topups',{method:'POST',body:json({amount_usd:String(data.amount_usd),coin:data.coin,accept_terms:true})});
   state.walletRef=result.topup.reference;await loadWallet();render();toast('Deposit invoice generated. Confirm the address and network before sending cryptocurrency.');return;
 }
 if(f.dataset.form==='order'){
   const out=await api('/orders',{method:'POST',body:json({plan_id:data.plan_id,domain:data.domain,billing_period:data.billing_period})});toast('Order saved! Redirecting to your hosting dashboard.');
   go('dashboard');await loadOrders();render();
   if(state.cfg.setup.payments){payOrder(out.order.id);}else toast('Crypto checkout is not configured yet. Order saved as unpaid.',true);return;
 }
 if(f.dataset.form==='domain'){
   await api('/domains/requests',{method:'POST',body:json({domain:data.domain,note:data.note})});toast('Domain enquiry submitted. We have not registered or reserved it.');await loadRequests();render();return;
 }

 if(f.dataset.form==='manual-request'){
   if(offlinePreview)throw new Error('Sign in to HostNova to create a real invoice.');
   const out=await api('/manual-cpanel/orders',{method:'POST',body:json({desired_name:data.desired_name,plan_id:data.plan_id,period:'monthly',coin:data.coin,notes:data.notes,fallback_allowed:!!data.fallback_allowed})});
   await loadManualCustomer();render();
   const created=(state.manualOrders||[]).find(o=>o.id===out.order?.id);
   if(out.reused)toast('Your previous unpaid cPanel invoice is saved in the cart. Continue paying that invoice.');
   if(out.payment_ready && created?.wallet_address){openCpanelPaymentPopup(created);}
   else if(!out.reused)toast('Monthly invoice saved, but checkout is paused. Do not send funds until payment instructions are available.',true);
   return;
 }
 if(f.dataset.form==='manual-deliver'){
   const out=await api('/admin/manual-cpanel/orders/'+encodeURIComponent(f.dataset.id)+'/deliver',{method:'POST',body:json({login_url:data.login_url,username:data.username,temporary_password:data.temporary_password||''})});
   state.adminCpanelEditingId=null;
   await loadManualAdmin();render();toast(out.message||'cPanel access saved.');return;
 }
 if(f.dataset.form==='domain-search'){
   const term=String(data.keyword||'').trim();state.domainSearch=term;state.domainResults=makeSuggestions(term);state.domainLimit=16;state.domainSort='popular';state.domainQuotes={};state.domainNotice='';
   if(!state.domainResults.length)throw new Error('Enter a valid brand or domain name, such as example.com.');
   if(state.cfg?.setup?.domains && !offlinePreview){
     const result=await api('/domains/search?keyword='+encodeURIComponent(term));
     state.domainResults=result.candidates;
     state.domainQuotes=Object.fromEntries((result.results||[]).map(x=>[x.domain,x]));
     state.domainNotice=result.notice||'';
   }
   render();$('#domain-studio')?.scrollIntoView({behavior:'smooth',block:'start'});return;
 }
 if(f.dataset.form==='owned-domain'){
   const domain=String(data.domain||'').trim().toLowerCase();if(!validClientDomain(domain))throw new Error('Enter a valid domain name.');await api('/domains/owned',{method:'POST',body:json({domain})});await loadOwnedDomains();render();toast('Domain saved. Ownership has not been verified.');return;
 }
 if(f.dataset.form==='cart-order'){
   const selected=state.cart.hosting;if(!selected)throw new Error('No hosting plan selected.');if(!data.confirmed_ownership)throw new Error('Confirm that you control the domain.');if(state.cart.domains.includes(String(data.domain||'').trim().toLowerCase()))throw new Error('The domain is in your unverified quote list. Register or confirm ownership before purchasing hosting.');
   const out=await api('/orders',{method:'POST',body:json({plan_id:selected.id,domain:data.domain,billing_period:selected.period})});state.cart.hosting=null;persistCart();state.cartOpen=false;toast('Hosting order created. Open My cPanel hosting to review it.');go('hosting');await loadOrders();render();if(state.cfg.setup.payments){payOrder(out.order.id);}else toast('Crypto payments are not configured yet. Order is unpaid.',true);return;
 }
 if(f.dataset.form==='ticket'){
   await api('/tickets',{method:'POST',body:json({category:data.category,order_id:data.order_id||null,subject:data.subject,body:data.body})});
   state.ticketDetail=null;await loadTickets();render();toast('Support ticket submitted. You can follow replies here.');return;
 }
 if(f.dataset.form==='ticketreply'){
   const ticketId=f.dataset.id;
   if(!ticketId)throw new Error('Choose a support ticket first.');
   await api('/tickets/'+encodeURIComponent(ticketId)+'/reply',{method:'POST',body:json({body:data.body})});
   await loadTickets();state.ticketDetail=await api('/tickets/'+encodeURIComponent(ticketId));render();toast('Your reply has been sent.');return;
 }
 if(f.dataset.form==='business-settings'){
   const percent=Number(data.domain_markup_percent);
   if(!Number.isInteger(percent)||percent<0||percent>100)throw new Error('Enter a whole markup percentage from 0 to 100.');
   const result=await api('/admin/settings',{method:'PATCH',body:json({domain_markup_percent:percent,support_email:data.support_email})});
   state.adminSettings={...state.adminSettings,...result};state.cfg=await api('/public');render();toast('Pricing settings saved. New quotations use '+percent+'%.');return;
 }
 if(f.dataset.form==='change-password'){
   const result=await api('/auth/change-password',{method:'POST',body:json({current_password:data.current_password,new_password:data.new_password})});
   f.reset();toast(result.message);return;
 }
 if(f.dataset.form==='change-email'){
   const result=await api('/auth/change-email',{method:'POST',body:json({email:data.email,current_password:data.current_password})});
   state.user=(await api('/auth/me')).user;
   state.cfg=await api('/public');render();toast(result.message);return;
 }
 if(f.dataset.form==='admin-banner'){
   const idx=Number(f.dataset.index),previous=(state.cfg?.banners||BANNER_SLIDES)[idx];
   const banner={eyebrow:data.eyebrow,head:data.head,accent:data.accent,body:data.body,tag:data.tag,button:data.button,action:data.action,enabled:!!data.enabled,art:previous?.art||'✦'};
   await api('/admin/banners',{method:'PATCH',body:json({index:idx,banner})});
   state.cfg=await api('/public');render();toast('Banner '+(idx+1)+' saved for the homepage and customer dashboard.');return;
 }
 if(f.dataset.form==='cpanel-payment-toggle'){
   const enabled=!!data.enabled;
   if(enabled&&!window.confirm('Enable LIVE direct crypto cPanel checkout? Invoices will display your receiving address. Ensure your wallet is correct.'))return;
   const response=await api('/admin/cpanel-payments',{method:'PATCH',body:json({enabled})});
   state.adminSettings={...state.adminSettings,cpanel_payments_enabled:response.enabled};state.cfg=await api('/public');render();toast(response.message);return;
 }
 if(f.dataset.form==='plan'){
   const month=Math.round(Number(data.month)*100);
   await api('/admin/plans/'+encodeURIComponent(f.dataset.id),{method:'PATCH',body:json({price_month_cents:month,enabled:!!data.enabled})});
   const pub=await api('/public');state.cfg=pub;await loadAdmin();render();toast('Plan updated. Existing order prices were not changed.');return;
 }
 }catch(err){
   if(f.dataset.form==='register')registrationFieldError(f,err.message);
   if(f.dataset.form==='login-otp' && ['SESSION_EXPIRED','AUTH_REQUIRED'].includes(err.code)){
     authGeneration++;state.loginOtpPending=false;state.pendingLoginEmail=null;
     state.otpResendAvailableAt=0;clearPrivateView();
     toast('This login request has expired. Please sign in once to receive a new code.');
     go('login');render();return;
   }
       if(!state.logoutInProgress){
         if(f.dataset.form==='domain-purchase'){
           // Keep checkout failures visible without displaying backend diagnostics
           // or an alarming red banner during ordinary payment selection.
           const raw=String(err.message||'');
           const guidance=/minimum|below.*amount|amount.*minimum/i.test(raw)
             ? 'This payment option cannot process the selected amount. Choose another supported cryptocurrency and try again.'
             : /oxapay|nowpayments|payment provider|merchant|invoice creation|payment gateway/i.test(raw)
               ? 'We could not start your payment. Your domain is still in your cart. Please try again or contact HostNova support.'
               : raw;
           let hint=f.querySelector('.hn-domain-checkout-feedback');
           if(!hint){hint=document.createElement('p');hint.className='hn-domain-checkout-feedback';hint.setAttribute('role','alert');f.append(hint);}
           hint.textContent=guidance;
           hint.scrollIntoView?.({block:'nearest',behavior:'smooth'});
         }else toast(err.message,true);
       }
 }finally{
   if(isAuthForm)authFormInProgress=false;
   submittingForms.delete(f);if(submit&&submit.isConnected)submit.disabled=false;
 }}
function cryptoSelect(kind='other'){const options=kind==='domain'?(state.cfg?.domain_payment_methods||[]):(state.cfg?.payment_methods||[]);return `<div class="field"><label>Choose cryptocurrency to pay with</label><select name="coin" class="input" required>${options.map(c=>`<option value="${esc(c.id)}">${esc(c.label)} — ${esc(c.network)}</option>`).join('')}</select><p class="help">${kind==='domain'?'When your invoice opens, follow the secure payment page to confirm the cryptocurrency, network and exact amount before sending funds.':'Follow the issued invoice and verify the correct cryptocurrency, network and amount before paying.'}</p></div>`;}
function goPayment(p){state.currentPayment=p;go('payment?ref='+encodeURIComponent(p.reference));render();}
function payOrder(id){modal('Pay with cryptocurrency',`<p>Choose your coin and network. Hosting is activated only after blockchain settlement is verified.</p>${cryptoSelect()}`,async fd=>{
  const out=await api('/orders/'+id+'/pay',{method:'POST',body:json({coin:fd.get('coin')})});goPayment(out);
});}
function paymentPage(){const p=state.currentPayment;if(!p)return `<main class="inner-page"><div class="container"><h1 class="page-title">Crypto payment</h1><p>Loading your secure payment details...</p></div></main>`;
  return `<main class="inner-page"><div class="container" style="max-width:760px"><a href="#/dashboard" class="link">← My hosting dashboard</a><h1 class="page-title mt20">Complete your crypto payment.</h1><p class="page-subtitle">Send the exact amount on the correct network. Do not send another coin or use another network.</p>
  <div class="surface"><div class="card-header"><h3>HostNova crypto invoice</h3>${pill(p.status==='success'?'success':p.provider_status||p.status)}</div>
  <div class="receipt-row"><span>Package reference value</span><strong>${fmt(p.amount_usd_cents)} USD</strong></div>
  <div class="receipt-row"><span>Payment asset</span><strong>${esc(p.pay_currency?.toUpperCase())}</strong></div>
  <div class="receipt-row"><span>Blockchain network</span><strong>${esc(p.payment_network)}</strong></div>
  <div class="receipt-row"><span>Exact amount to send</span><strong class="mono">${esc(p.pay_amount)} ${esc(p.pay_currency?.toUpperCase())}</strong></div>
  <div class="field mt20"><label>Payment address</label><div class="surface" style="padding:12px;word-break:break-all;border:1px solid #405578"><span class="mono">${esc(p.pay_address)}</span></div></div>
  ${p.payin_extra_id?`<div class="notice mt20"><b>Required memo / destination tag:</b> ${esc(p.payin_extra_id)}. Include this along with the wallet address.</div>`:''}
  <div class="table-actions mt20"><button class="btn btn-secondary" data-action="copy-crypto-address">Copy wallet address</button><button class="btn" data-action="verify-crypto">Check payment status ↻</button></div>
  <p class="notice mt20">Sending funds does not instantly activate hosting. We verify the final provider status before WHM creates your cPanel account. Partial, late or incorrect payments require support review.</p>
  <p class="help mt20">Reference: ${esc(p.reference)} · Provider status: ${esc(p.provider_status||'waiting')} · You can return here from My Hosting.</p></div></div></main>`;
}
async function handleAction(e){const link=e.target.closest('[data-scroll]');if(link){e.preventDefault();const section=link.dataset.scroll;if(route()!=='home'){state.pendingScrollSection=section;go('home');}else $('#'+section)?.scrollIntoView({behavior:'smooth',block:'start'});return;}
 const el=e.target.closest('[data-action],[data-click]');if(!el)return;
 const action=el.dataset.action||el.dataset.click;const id=el.dataset.id;
 try{
 if(action==='admin-refresh-activity'){await loadAdminActivity();render();updateAdminClock();return;}
 if(action==='admin-activity-open'){if(el.dataset.tab==='support'){go('support');return;}state.adminTab=el.dataset.tab||'overview';await refreshPage();render();updateAdminClock();return;}
 if(action==='admin-tab'){state.adminTab=el.dataset.tab;if(state.adminTab==='finance')await loadFinanceSummary();if(state.adminTab==='users')await loadAdminUsers();if(state.adminTab==='messages')await Promise.all([loadAdminUsers(),loadAdminMessages()]);render();requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));return;}
 if(action==='admin-refresh-message-status'){await loadAdminMessages();render();toast('Message status refreshed. Accepted by Resend is not the same as delivered to inbox.');return;}
 if(action==='admin-retry-message-email'){const out=await api('/admin/messages/'+encodeURIComponent(id)+'/retry-emails',{method:'POST',body:'{}'});await loadAdminMessages();render();toast(out.message);return;}
 if(action==='admin-view-customer'){state.selectedCustomer=await api('/admin/users/'+encodeURIComponent(id));render();return;}
 if(action==='admin-close-customer'){state.selectedCustomer=null;render();return;}
 if(action==='admin-users-page'){state.adminUserPage=Math.max(1,Number(el.dataset.page)||1);state.selectedCustomer=null;await loadAdminUsers();render();return;}
 if(action==='admin-message-user'){
   state.adminTab='messages';if(!state.adminUsers)await loadAdminUsers();await loadAdminMessages();render();
   const sel=$('#hnMessageRecipient');if(sel){if(![...sel.options].some(o=>o.value===id)){const u=state.selectedCustomer?.user||state.adminUsers?.users?.find(u=>u.id===id);if(u){sel.add(new Option(u.name+' — '+u.email,id));}}sel.value=id;}
   requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));return;
 }
 if(['admin-user-suspend','admin-user-restore','admin-user-signout'].includes(action)){
   const operation={'admin-user-suspend':'suspend','admin-user-restore':'restore','admin-user-signout':'signout'}[action];
   const reasonField=operation==='suspend'?'<div class="field"><label>Reason for suspension</label><textarea class="input" name="reason" minlength="8" maxlength="400" required></textarea></div>':'';
   modal('Confirm customer account action',`<p>This ${esc(operation)} action will be recorded in the audit history. ${operation==='suspend'?'All active sessions will be revoked. The user cannot sign in until restored.':operation==='signout'?'Every active device session will be revoked.':'The user will be able to sign in again.'}</p>${reasonField}<label class="hn-manual-checkbox"><input type="checkbox" name="confirm" required/> I understand and confirm this change.</label>`,async fd=>{
     if(!fd.has('confirm'))throw new Error('Confirmation is required.');
     const out=await api('/admin/users/'+encodeURIComponent(id)+'/action',{method:'POST',body:json({action:operation,reason:String(fd.get('reason')||'')})});
     await loadAdminUsers();state.selectedCustomer=await api('/admin/users/'+encodeURIComponent(id));render();toast(out.message);
   },{submitText:'Confirm action'});return;
 }
 if(action==='message-mark-read'){await api('/my/messages/'+encodeURIComponent(id)+'/read',{method:'POST',body:'{}'});await loadInbox();render();return;}
 if(action==='admin-finance-export'){
   const period=document.getElementById('hn-finance-statement-period')?.value||'month';
   const format=el.dataset.format;
   if(!['month','week','all'].includes(period)||!['csv','pdf'].includes(format))throw new Error('Invalid statement period or format.');
   // Native browser file download preserves the authenticated HostNova cookie.
   window.location.href='/api/admin/finance/statement?period='+encodeURIComponent(period)+'&format='+encodeURIComponent(format);
   return;
 }
 if(action==='admin-cpanel-filter'){
   const filter=el.dataset.filter;
   if(!['action','unpaid','active','all'].includes(filter))return;
   state.adminCpanelFilter=filter;
   state.adminCpanelEditingId=null;
   render();return;
 }
 if(action==='admin-cpanel-manage'){
   const order=state.manualAdmin?.orders?.find(o=>o.id===id);
   if(!order)throw new Error('cPanel order was not found.');
   state.adminCpanelEditingId=state.adminCpanelEditingId===id?null:id;
   render();
   if(state.adminCpanelEditingId)requestAnimationFrame(()=>{
     const block=document.getElementById('hn-cpanel-order-'+id);
     block?.scrollIntoView({behavior:'smooth',block:'nearest'});
     block?.querySelector('[name="login_url"]')?.focus({preventScroll:true});
   });
   return;
 }
 if(action==='admin-test-activity-telegram'){
   el.disabled=true;
   try{const result=await api('/admin/test-activity-telegram',{method:'POST',body:'{}'});toast(result.message);}
   finally{if(el.isConnected)el.disabled=false;}
   return;
 }
 if(action==='cpanel-telegram-test'){
   el.disabled=true;
   try{const result=await api('/admin/manual-cpanel/test-telegram',{method:'POST'});toast(result.message);}
   finally{if(el.isConnected)el.disabled=false;}
   return;
 }
 if(action==='menu'){const open=$('#site-menu')?.classList.toggle('open');el.setAttribute('aria-expanded',String(!!open));return;}
 if(action==='reset-have-code'){passwordResetDialog($('#resetEmail')?.value||'');return;}
 if(action==='show-password'){const target=document.getElementById(el.dataset.for);if(!target)return;const showing=target.type==='text';target.type=showing?'password':'text';el.textContent=showing?'Show':'Hide';el.setAttribute('aria-label',showing?'Show password':'Hide password');return;}
 if(action==='period'){state.period=el.dataset.period;render();return;}
 if(action==='choose'){choosePlan(el.dataset.plan);return;}
 if(action==='slide-next'||action==='slide-prev'||action==='slide-to'){state.slideIndex=action==='slide-next'?(state.slideIndex+1)%visibleBanners().length:action==='slide-prev'?(state.slideIndex+visibleBanners().length-1)%visibleBanners().length:Number(el.dataset.slide)||0;updateBanner();return;}
 if(action==='domain-more'){state.domainLimit=Math.min(state.domainLimit+16,state.domainResults.length);render();return;}
 if(action==='domain-focus'){if(route()!=='domains'){go('domains');setTimeout(()=>$('#domainSearchInput')?.focus(),150);}else{$('#domain-studio')?.scrollIntoView({behavior:'smooth',block:'start'});$('#domainSearchInput')?.focus();}return;}
 if(action==='go-hosting'){go('hosting');return;}
 if(action==='go-billing'){go('billing');return;}
 if(action==='go-support'){go('support');return;}
 if(action==='cart-open'){state.cartOpen=true;render();return;}
 if(action==='cart-close'){state.cartOpen=false;render();return;}
 if(action==='cart-add-domain'){
  if(!needAuth('dashboard')){toast('Sign in to save your domain enquiry.');return;}
  const domain=String(el.dataset.domain||'').toLowerCase();
  if(!validClientDomain(domain)||!state.domainResults.includes(domain))throw new Error('Please search for a domain first.');
  if(state.cart.domains.includes(domain))return;
  if(state.cart.domains.length>=15)throw new Error('Up to 15 domains can be requested at once.');
  if(state.cfg?.setup?.domains && !offlinePreview && state.domainQuotes[domain]?.availability!=='available'){
    el.disabled=true;el.textContent='Checking...';
    try{const quote=await api('/domains/check?domain='+encodeURIComponent(domain));
      state.domainQuotes[domain]=quote;
      if(quote.availability==='unavailable'){render();toast('This domain is already registered. Choose another name.',true);return;}
      if(quote.availability!=='available'||quote.premium||quote.price_usd_cents===null){render();toast('Dynadot could not confirm a standard price. Request a quotation.',true);return;}
    }finally{el.disabled=false;}
  }
  if(!domainSelectable(domain))throw new Error('Dynadot reports this domain is unavailable.');
  state.cart.domains.push(domain);state.cart.addedAt=state.cart.addedAt||{};state.cart.addedAt[domain]=Date.now();persistCart();render();
  toast('Added to domain cart. Live prices are rechecked before payment and registration.');return;
 }
 if(action==='cart-refresh-quote'){
   const field=document.querySelector('form[data-form="domain-purchase"] [name="domain"]');
   const domain=field?.value;
   if(!validClientDomain(domain))throw new Error('Choose a valid domain first.');
   el.disabled=true;
   try{const q=await api('/domains/check?domain='+encodeURIComponent(domain));state.domainQuotes[domain]=q;
     if(q.availability!=='available'||q.price_usd_cents==null)toast('Dynadot could not confirm a purchasable live price. Choose another domain.',true);
     else toast('Dynadot confirmed the current quote for '+domain+': '+fmt(q.price_usd_cents));
     render();}
   finally{if(el.isConnected)el.disabled=false;}
   return;
 }
 if(action==='cpanel-cancel-invoice'){
   if(!window.confirm('Confirm you have NOT sent any crypto for this cPanel invoice. Cancel unpaid invoice and remove it from your cart?'))return;
   const out=await api('/manual-cpanel/orders/'+encodeURIComponent(id)+'/cancel',{method:'POST',body:json({no_payment_sent:true})});
   await loadManualCustomer();render();toast(out.message);return;
 }
 if(action==='cart-refresh'){
   el.disabled=true;
   try{await Promise.all([loadDomainOrders(),loadManualCustomer()]);render();toast('Cart refreshed from verified HostNova order records.');}
   finally{if(el.isConnected)el.disabled=false;}
   return;
 }
 if(action==='cart-hide-expired-domain-invoice'){
   const order=state.domainOrders.find(o=>o.id===id);
   if(!order||!domainInvoiceExpired(order))throw new Error('Only expired invoices can be hidden. Cancel a still-payable invoice through the menu.');
   hideCartInvoice(id);render();toast('Expired invoice hidden from cart. Its history remains in Domain Centre.');return;
 }
 if(action==='cart-remove-domain'){state.cart.domains=state.cart.domains.filter(d=>d!==el.dataset.domain);persistCart();render();return;}
 if(action==='cart-remove-hosting'){state.cart.hosting=null;persistCart();render();return;}
 if(action==='cart-checkout'){if(!cartCount())throw new Error('Your cart is empty.');state.cartOpen=false;go('cart-checkout');return;}
 if(action==='remove-owned'){await api('/domains/owned/'+encodeURIComponent(id),{method:'DELETE'});await loadOwnedDomains();render();toast('Saved domain removed.');return;}
 if(action==='submit-domain-cart'){if(!state.cart.domains.length)throw new Error('No domains selected.');el.disabled=true;const selected=[...state.cart.domains];let processed=0;try{for(const domain of selected){await api('/domains/requests',{method:'POST',body:json({domain,note:'Domain availability and price quotation requested from HostNova cart; no registration performed.'})});processed++;state.cart.domains=state.cart.domains.filter(d=>d!==domain);persistCart();}}finally{await loadRequests().catch(()=>{});render();}toast(processed+' domain '+(processed===1?'enquiry':'enquiries')+' submitted. None is registered or reserved.');return;}
 if(action==='register-next'||action==='register-back'){
   const form=$('#hn-register-form');if(!form)return;
   const current=Number(form.dataset.step||1);
   if(action==='register-next'){
     const inputs=form.querySelectorAll(`[data-register-step="${current}"] input, [data-register-step="${current}"] textarea, [data-register-step="${current}"] select`);
     for(const input of inputs){if(!input.checkValidity()){input.reportValidity();return;}}
     if(current===3)return;
   }
   const next=current+(action==='register-next'?1:-1);
   setRegistrationStep(form,next);
   const feedback=form.querySelector('.hn-register-feedback');if(feedback)feedback.hidden=true;
   form.querySelector('[data-register-step="'+form.dataset.step+'"] input')?.focus();
   return;
 }
 if(action==='login-otp-resend'){
   if(state.otpResendInFlight || otpResendRemaining())return;
   state.otpResendInFlight=true;el.disabled=true;
   try{
     const out=await api('/auth/login/send',{method:'POST',body:'{}'});
     state.otpResendAvailableAt=Date.now()+Math.max(60,out.resend_after_seconds||0)*1000;
     toast(out.message);
   }finally{state.otpResendInFlight=false;updateOtpResendButton();}
   return;
 }
 if(action==='login-otp-cancel'){
   try{await api('/auth/logout',{method:'POST',body:'{}'});}catch{}
   authGeneration++;state.loginOtpPending=false;state.pendingLoginEmail=null;
   state.otpResendAvailableAt=0;clearPrivateView();window.location.replace(adminPortalMode?'/admin#/login':'/#/login');return;
 }
 if(action==='logout'||action==='logout-and-register'){await api('/auth/logout',{method:'POST'});state.user=null;state.loginOtpPending=false;clearIdleTimer();state.ownedDomains=[];state.cart={domains:[],hosting:null};state.cartOpen=false;state.orders=[];state.payments=[];state.wallet=null;state.tickets=[];state.ticketDetail=null;state.admin=null;state.manualAdmin=null;state.manualOrders=[];state.manualConfig=null;window.location.replace(adminPortalMode?'/admin#/login':(action==='logout-and-register'?'/#/register':'/#/login'));return;}

 if(action==='domain-preflight'){
   state.domainPreflight=await api('/admin/domain-setup/preflight');render();toast('Domain checkout and registrar credit checks completed.');return;
 }
 if(action==='provider-balance-refresh'){
   state.providerBalances=await api('/admin/provider-balances');render();toast('Latest provider balances loaded.');return;
 }
 if(action==='admin-release-expired-domain'){
   if(!window.confirm('Check the original provider invoice before releasing this expired reservation? This will NOT cancel any crypto transfer. Paid or uncertain orders stay blocked for review.'))return;
   const out=await api('/admin/domain-orders/'+encodeURIComponent(id)+'/release-expired',{method:'POST',body:'{}'});
   await loadAdminFinance();render();toast(out.message,!out.released);return;
 }
 if(action==='admin-review-uncertain-domain'){
   const order=state.adminDomains.find(x=>x.id===id);
   if(!order || order.status!=='needs_review' || order.payment_status!=='creation_uncertain' || order.payment_id)throw new Error('This is not an unconfirmed invoice creation attempt.');
   modal('Review missing payment invoice',`<p><b>${esc(order.domain)}</b> · ${fmt(order.price_cents)}</p>
     <p class="notice">This order has NO confirmed payment provider invoice ID or address. The API request could still have succeeded without HostNova receiving its response. Do not assume the absence of a payment ID proves no payment exists.</p>
     <p>First open the original provider merchant dashboard and search payment history around ${esc(adminTimeText(order.created_at))} for the EXACT order reference shown below. Confirm that there is no provider payment, incoming transfer or active invoice for it. If any record exists or you are unsure, CANCEL THIS ACTION and contact provider support.</p>
     <div class="field"><label>Type the full HostNova order reference to confirm</label><input class="input" name="reference" required autocomplete="off" value="" placeholder="${esc(order.reference)}"/></div>
     <div class="field"><label>What did you verify with the original provider? (minimum 25 characters)</label><textarea class="input" name="review_note" minlength="25" maxlength="700" required placeholder="Checked NOWPayments payments around the invoice time and order ID; no matching provider transaction found."></textarea></div>
     <label><input type="checkbox" required name="confirmed_provider_absence"/> I personally checked the merchant account and confirmed no matching payment or provider invoice exists. No cryptocurrency was sent.</label>
     <p class="help">This audited owner-only action releases this domain's failed checkout and retains the old reference. It does not cancel, refund, or delete anything at the original provider. A later signed provider event will be flagged for investigation.</p>`,async fd=>{
       const out=await api('/admin/domain-orders/'+encodeURIComponent(id)+'/review-uncertain',{
         method:'POST',body:json({reference:String(fd.get('reference')||''),review_note:String(fd.get('review_note')||''),confirmed_provider_absence:fd.has('confirmed_provider_absence')})});
       await loadAdminFinance();render();toast(out.message);
     },{submitText:'Release after verified manual review'});return;
 }
 if(action==='domain-register'){
   const order=state.adminDomains.find(x=>x.id===id);
   if(!order||order.status!=='paid'||order.payment_status!=='finished')throw new Error('Only settled, paid orders can be registered.');
   modal('Register using Dynadot credit',`<p>HostNova normally registers automatically after payment. Manually retry only if a previous registration attempt was NEVER made and available Dynadot credit is sufficient to cover <strong>${fmt(order.supplier_cost_cents)}</strong>.</p><p class="notice">Registration charges Dynadot account credit. Check there is no existing purchase at Dynadot; never repeat an uncertain registration attempt.</p><label class="field"><input type="checkbox" required name="registrar_order_confirmed_absent"/> I checked Dynadot: the domain has not already been registered from this order.</label>`,async fd=>{
     const out=await api('/admin/domain-orders/'+encodeURIComponent(id)+'/register',{method:'POST',body:json({registrar_order_confirmed_absent:fd.has('registrar_order_confirmed_absent')})});
     await loadAdminFinance();render();toast(out.message,!out.ok);
   },{submitText:'Register with Dynadot — charge supplier credit'});return;
 }
 if(action==='domain-reconcile'){
   const out=await api('/admin/domain-orders/'+encodeURIComponent(id)+'/reconcile',{method:'POST'});
   await loadAdminFinance();render();toast(out.message);return;
 }
 if(action==='domain-open-invoice'){
   const order=state.domainOrders.find(x=>x.id===id);
   if(!order)throw new Error('Domain invoice is not loaded. Refresh your purchases and try again.');
   openDomainInvoicePopup(order);return;
 }
 if(action==='domain-cancel-invoice'){
   if(!window.confirm('Cancel this unpaid domain invoice? Do not use its payment address. Any payment already sent must be reviewed by support.'))return;
   const out=await api('/domain-orders/'+encodeURIComponent(id)+'/cancel',{method:'POST',body:'{}'});
   await loadDomainOrders();render();toast(out.message);return;
 }
 if(action==='domain-check-payment'){
   const result=await api('/domain-orders/'+encodeURIComponent(id)+'/check-payment',{method:'POST'});
   await loadDomainOrders();render();toast('Domain status: '+result.status);return;
 }
 if(action==='manual-open-invoice'||action==='manual-payment-sent'){
   const order=state.manualOrders.find(o=>o.id===id);
   if(!order||order.invoice_state!=='ready'||order.status!=='awaiting_payment')throw new Error('Your payment invoice is not available.');
   openCpanelPaymentPopup(order);return;
 }
 if(action==='manual-check-payment'){
   const out=await api('/manual-cpanel/orders/'+encodeURIComponent(id)+'/check-payment',{method:'POST'});
   await loadManualCustomer();render();toast(out.message||('Payment status: '+out.payment));return;
 }
 if(action==='manual-issue-payment'){
   const out=await api('/manual-cpanel/orders/'+encodeURIComponent(id)+'/invoice',{method:'POST'});
   await loadManualCustomer();render();
   const invoice=(state.manualOrders||[]).find(o=>o.id===id);
   if(out.payment_ready&&invoice?.wallet_address)openCpanelPaymentPopup(invoice);
   else toast(out.message,true);return;
 }
 if(action==='manual-reveal'){
   if(!confirm('The password can be revealed only once. Copy it immediately and change it in cPanel. Continue?'))return;
   const r=await api('/manual-cpanel/orders/'+encodeURIComponent(id)+'/reveal-password',{method:'POST'});
   // Use a dialog, never a toast or URL. Server already deleted its encrypted copy.
   modal('Temporary cPanel password — COPY NOW',`<p>${esc(r.notice)}</p><p class="hn-reveal-secret">${esc(r.password)}</p><p>Write it somewhere safe before closing this window.</p>`,async()=>{});
   await loadManualCustomer();return;
 }
 if(action==='wallet-pay'){
   const order=state.orders.find(x=>x.id===id);if(!order||order.status!=='pending_payment')throw new Error('Order is not awaiting payment.');
   modal('Pay from HostNova Balance',`<p>Pay <strong>${fmt(order.amount_usd_cents)}</strong> for <strong>${esc(order.domain)}</strong> with your current USD credit (${fmt(state.wallet?.balance_cents||0)} available).</p><p class="help">This payment cannot be reversed from your dashboard. Hosting setup follows after payment. Contact support for eligible refunds.</p><label class="hn-wallet-terms"><input name="agree" type="checkbox" required/> Confirm debit from my balance</label>`,async fd=>{
     if(!fd.has('agree'))throw new Error('Confirm your wallet purchase.');
     await api('/wallet/pay-hosting',{method:'POST',body:json({order_id:id,confirm:true})});
     await Promise.all([loadOrders(),loadWallet()]);toast('Paid from HostNova Balance. Hosting activation is now pending.');go('hosting');render();
   });return;
 }
 if(action==='wallet-invoice'){state.walletRef=el.dataset.ref;render();return;}
 if(action==='wallet-copy'){const p=state.wallet?.topups?.find(x=>x.reference===state.walletRef);if(!p?.pay_address)throw new Error('Address unavailable.');await navigator.clipboard.writeText(p.pay_address);toast('Address copied. Check the network before sending.');return;}
 if(action==='wallet-check'){el.disabled=true;const r=await api('/wallet/topups/'+encodeURIComponent(el.dataset.ref)+'/verify',{method:'POST'});await loadWallet();render();toast(r.status==='confirmed'?'Top-up confirmed and balance credited.':'Payment status: '+r.status);return;}
 if(action==='pay'){payOrder(id);return;}
 if(action==='copy-crypto-address'){if(!state.currentPayment?.pay_address)throw new Error('Payment address unavailable');await navigator.clipboard.writeText(state.currentPayment.pay_address);toast('Payment address copied. Check the correct network.');return;}
 if(action==='verify-crypto'){if(!state.currentPayment)throw new Error('No payment selected.');el.disabled=true;const result=await api('/payments/'+encodeURIComponent(state.currentPayment.reference)+'/verify',{method:'POST'});if(result.status==='success'){toast('Cryptocurrency payment confirmed. Hosting activation is being processed.');go('dashboard');await refreshPage();}else{toast('Payment status: '+result.status);await refreshPage();}return;}
   if(action==='renew'){
     const order=state.orders.find(o=>o.id===id);
     if(!order||order.status!=='active')return;
     modal('Renew hosting',`<p>Renew <strong>${esc(order.domain)}</strong> for another ${order.billing_period==='yearly'?'year':'month'}. The current plan price applies. This is a manual crypto payment, not a subscription.</p>${cryptoSelect()}<label class="field"><span>Confirm renewal</span><input type="checkbox" required name="agree"/></label>`,async fd=>{
       if(!fd.has('agree'))throw new Error('Confirm this renewal.');
       const out=await api('/orders/'+id+'/renew',{method:'POST',body:json({coin:fd.get('coin')})});
       goPayment(out);
     });return;
   }
   if(action==='viewticket'){state.ticketDetail=await api('/tickets/'+encodeURIComponent(id));render();return;}
 if(action==='cpanel'){el.disabled=true;const out=await api('/orders/'+id+'/cpanel',{method:'POST'});location.assign(out.url);return;}
 if(action==='copydns'){await navigator.clipboard.writeText((state.cfg?.nameservers||[]).join('\n'));toast('Nameservers copied.');return;}
 if(action==='provision'){el.disabled=true;const out=await api('/admin/orders/'+id+'/provision',{method:'POST'});toast(out.message);await refreshPage();return;}
 if(action==='retry'){modal('Recheck before retrying','<p>This WHM operation may already have succeeded even if the connection timed out. Check the domain and username in WHM first.</p><label class="field"><span>I checked WHM: no account was created</span><input type="checkbox" name="confirm" required/></label>',async fd=>{if(!fd.has('confirm'))throw new Error('WHM verification is required.');const result=await api('/admin/orders/'+id+'/recheck-and-retry',{method:'POST',body:json({confirmed_absent_in_whm:true})});toast(result.message);});return;}
 if(action==='markactive'){modal('Mark an existing WHM account active','<p>Use this only after you have verified the account exists in WHM under the exact username. This does not create an account.</p><div class="field"><label>Existing cPanel username</label><input class="input" name="username" required minlength="2" maxlength="16" placeholder="user123"/></div>',async fd=>{const result=await api('/admin/orders/'+id+'/mark-active',{method:'POST',body:json({cpanel_username:fd.get('username')})});toast(result.message);});return;}
 }catch(err){toast(err.message,true);}finally{if(el.isConnected && el instanceof HTMLButtonElement)el.disabled=false;}
}
async function handleChange(e){const el=e.target;if(el.id==='hnMessageAudience'){if(el.value==='all'){const emailOpt=el.closest('form')?.querySelector('input[name=send_email]');if(emailOpt)emailOpt.checked=false;}const box=$('#hnMessageRecipientBox');if(box)box.hidden=el.value==='all';const emailBox=$('#hnMessageRecipientEmailBox');if(emailBox)emailBox.hidden=el.value==='all';return;}if(el.id==='planSelect'){state.checkoutPlan=el.value;render();return;}
 if(el.id==='domain-result-sort'){state.domainSort=el.value;render();return;}
 if(el.name==='billing_period'){state.period=el.value;render();return;}
 if(el.dataset.ticketstatus){try{await api('/admin/tickets/'+encodeURIComponent(el.dataset.ticketstatus),{method:'PATCH',body:json({status:el.value})});await loadTickets();state.ticketDetail=await api('/tickets/'+encodeURIComponent(el.dataset.ticketstatus));render();toast('Ticket status updated.');}catch(err){toast(err.message,true);}return;}
 if(el.dataset.domainstatus){try{await api('/admin/domain-requests/'+el.dataset.domainstatus,{method:'PATCH',body:json({status:el.value})});toast('Domain enquiry updated.');}catch(err){toast(err.message,true);}return;}}
async function init(){
  // The public configuration and session check do not depend on each other.
  // Run them in parallel so first render is one network RTT, not two.
  const [configResult,sessionResult]=await Promise.allSettled([
    offlinePreview?Promise.reject(new Error('Offline preview')):api('/public'),
    offlinePreview?Promise.reject(new Error('Offline preview')):api('/auth/me')
  ]);
  if(configResult.status==='fulfilled')state.cfg=configResult.value;
  else{
    state.cfg={brand:'HostNova',plans:defaults,setup:{database:false,payments:false,whm:false},nameservers:[]};
    if(!offlinePreview)toast('Could not reach the backend. Storefront is preview only.',true);
  }
  if(sessionResult.status==='fulfilled'){
    const r=sessionResult.value;
    if(r.login_otp_required){
      state.loginOtpPending=true;state.pendingLoginEmail=r.user.email;state.user=null;
      state.otpResendAvailableAt=Date.now()+(r.login_otp_resend_after_seconds||0)*1000;
    }
    else{state.user=r.user;startIdleTimer(r.user,r.last_activity_at);restoreCart();}
  } else if(!state.loginOtpPending){state.user=null;}
 // Foreground interaction renews the one-hour idle deadline; a background
 // tab or locked phone never sends artificial activity heartbeats.
 for(const eventName of ['pointerdown','pointermove','keydown','input','wheel','scroll','touchstart','touchmove'])
   document.addEventListener(eventName,trackRealActivity,{passive:true,capture:true});
 window.addEventListener('focus',()=>{if(!document.hidden)trackRealActivity();});
 document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)trackRealActivity(); // checks elapsed idle time before renewal
 });
 document.addEventListener('submit',handleForm);document.addEventListener('click',handleAction);document.addEventListener('change',handleChange);document.addEventListener('input',e=>{if(e.target?.id==='domain' && route()==='checkout')state.orderDomain=e.target.value;if(e.target?.id==='cartDomain')state.cartDomain=e.target.value;if(e.target?.id==='domainSearchInput')state.domainSearch=e.target.value;});
 // Update resend countdown without re-rendering (which would erase a typed OTP).
 setInterval(updateOtpResendButton,1000);
 setInterval(updateAdminClock,15000);
 // Keep the timeline reasonably current without asking the admin to refresh.
 // Read-only polling never changes order/payment status and does not run in a hidden tab.
 setInterval(async()=>{
   if(document.hidden || offlinePreview || route()!=='admin' || state.adminTab!=='overview' ||
     state.user?.role!=='admin' || state.loginOtpPending || document.querySelector('dialog[open]'))return;
   try{await loadAdminActivity();if(route()==='admin' && state.adminTab==='overview')render();}
   catch{ /* The next poll or manual refresh can recover from a network interruption. */ }
 },180000);
 // Keep paid/registered domains out of the active cart after a signed provider
 // callback, even if the customer leaves the page open. This is read-only and
 // never claims that an unconfirmed transfer was paid.
 setInterval(async()=>{
   if(document.hidden||offlinePreview||!state.user||state.user.role==='admin'||state.loginOtpPending||
     !['dashboard','domains','cart-checkout'].includes(route())||document.querySelector('dialog[open]'))return;
   try{
     const old=JSON.stringify((state.domainOrders||[]).map(o=>[o.id,o.status,o.payment_status]));
     const oldCart=(state.cart.domains||[]).join('|');
     await loadDomainOrders();
     const latest=JSON.stringify((state.domainOrders||[]).map(o=>[o.id,o.status,o.payment_status]));
     if(old!==latest||oldCart!==(state.cart.domains||[]).join('|'))render();
   }catch{ /* A transient connection issue cannot remove a paid order. */ }
 },180000);
 // Update visible countdown timers without destroying focused form inputs or OTP entry.
 setInterval(()=>{document.querySelectorAll('[data-invoice-deadline]').forEach(el=>{
    const remaining=Math.max(0,Math.ceil((new Date(el.dataset.invoiceDeadline).getTime()-Date.now())/1000));
    el.textContent=remaining?'Pay within '+durationText(remaining):'Payment window ended. Do not send funds to this invoice.';
    if(!remaining){el.closest('.hn-manual-admin-order, .hn-cart-item, .hn-payment-pop')?.querySelectorAll('[data-action="domain-open-invoice"]').forEach(btn=>btn.disabled=true);}
 });},1000);
 // Keep payment statuses current while a customer is on the cPanel page.
 // A signed provider webhook remains the primary confirmation source.
 setInterval(async()=>{
   if(document.hidden||route()!=='hosting'||!state.user||offlinePreview||!state.cfg?.setup?.cpanel_legacy_gateway)return;
   const pending=(state.manualOrders||[]).find(o=>o.status==='awaiting_payment'&&o.invoice_state==='ready'&&o.payment_provider_id&&!['expired','failed','refunded'].includes(o.provider_status));
   if(!pending)return;
   try{
     const result=await api('/manual-cpanel/orders/'+encodeURIComponent(pending.id)+'/check-payment',{method:'POST'});
     if(result.payment==='confirmed'){await loadManualCustomer();render();toast('Payment confirmed. cPanel activation pending; customer email notification queued.');}
     else if(result.payment==='expired'||result.payment==='failed'){await loadManualCustomer();render();}
   }catch{} // A temporary network failure must not mark a payment as confirmed.
 },180000);
 async function guardRoute(){
   const current=route();
   // Backward compatibility: links/bookmarks like /admin#/register used to
   // be forced back to /admin#/login with no explanation. Redirect guests to
   // the real customer sign-up page instead. Never create an owner account
   // through public customer registration.
   if(adminPortalMode && current==='register' && !state.user && !state.loginOtpPending){
     window.location.replace('/#/register');return true;
   }
   if(state.loginOtpPending){if(current!=='login-verify'){go('login-verify');return true;}return false;}
   if(current==='login-verify'){go('login');return true;}
   if(adminPortalMode){
     // Keep the admin credentials and emailed OTP on /admin, without a
     // redirect loop through the public login page on each hash change.
     if(!state.user){if(current!=='login'){go('login');return true;}return false;}
     if(state.user.role!=='admin'){window.location.replace('/#/dashboard');return true;}
     if(!new Set(['admin','adminwallet','support','account']).has(current)){go('admin');return true;}
     return false;
   }
   // All administrator sessions belong on the standalone /admin page.
   if(state.user?.role==='admin'){window.location.replace('/admin');return true;}
   if(PRIVATE_PAGES.has(current)&&!state.user){state.returnTo=ADMIN_PAGES.has(current)?null:current;go('login');return true;}
   // An unverified customer's account correction and code entry remain accessible.
   // Never let the dashboard or checkout render before email verification.
   if(verificationRequired() && VERIFY_FIRST_PAGES.has(current)){go('verify-email');return true;}
   if(ADMIN_PAGES.has(current)){go(state.user?'dashboard':'login');return true;}
   // Signed-in visitors see an explicit account-switch notice on login/register, not a surprising redirect.
   return false;
 }
 window.addEventListener('hashchange',async()=>{window.scrollTo({top:0,left:0,behavior:'instant'});if(await guardRoute())return;render();await refreshPage({navigation:true});requestAnimationFrame(()=>{if(route()==='home'&&state.pendingScrollSection){$('#'+state.pendingScrollSection)?.scrollIntoView({behavior:'smooth',block:'start'});state.pendingScrollSection=null;}});});
 if(await guardRoute())return;
 await refreshPage();window.scrollTo({top:0,left:0,behavior:'instant'});
}
init();
setInterval(()=>{if(['home','dashboard'].includes(route()) && $('#hn-slide-body') && !document.hidden && visibleBanners().length){state.slideIndex=(state.slideIndex+1)%visibleBanners().length;updateBanner();}},8000);
