'use strict';
const BASE='https://api-devapps.vfdbank.systems/vtech-wallet/api/v2/wallet2';
const paths={banks:'/bank',account:'/account/enquiry'};
function config(env=process.env){return {mode:'test',enabled:env.VFD_ENABLED==='true'&&env.VFD_MODE==='test'&&env.PAYMENT_MODE==='test',tokenConfigured:!!String(env.VFD_ACCESS_TOKEN||'').trim(),baseUrl:BASE};}
async function run(action,env=process.env,fetcher=(url,options)=>globalThis.fetch(url,options)){
 const cfg=config(env);if(!cfg.enabled||!cfg.tokenConfigured)return {ok:false,error:'Enable test mode and configure the development access token first.'};
 if(action!=='network'&&!Object.hasOwn(paths,action))return {ok:false,error:'Unsupported test'};
 const start=Date.now();let timer,stage="setup",controller;try{
 controller=new AbortController();timer=setTimeout(()=>controller.abort(),12000);stage="fetch";
 const response=await fetcher(BASE+paths[action==='network'?'banks':action],{method:'GET',headers:action==='network'?{Accept:'application/json'}:{Accept:'application/json',AccessToken:String(env.VFD_ACCESS_TOKEN).trim()},redirect:'manual',signal:controller.signal});
 const result={ok:false,httpStatus:response.status,latencyMs:Date.now()-start};
 if(action==='network')return {...result,ok:true,note:'HTTP response received without credentials; authentication not tested.'};
 if(response.status>=300&&response.status<400)return {...result,error:'VFD returned a redirect; confirm the endpoint with VFD.'};
 if(!response.ok)return {...result,error:response.status===401?'VFD authentication rejected.':response.status===403?'VFD access denied; check service permissions and IP policy.':response.status===404?'VFD endpoint not found.':response.status===429?'VFD rate limit reached.':'VFD returned an unsuccessful HTTP response.'};
 stage="decode";const body=await response.json();const code=String(body?.status??'');
 result.providerStatus=/^[0-9]{1,4}$/.test(code)?code:null;
 const data=body?.data;
 if(code!=='00'&&!(action==='banks'&&Array.isArray(body)))return {...result,error:'VFD did not report success.'};
 if(action==='banks'){const list=Array.isArray(body)?body:data;if(!Array.isArray(list))return {...result,error:'Unexpected bank directory response format.'};return {...result,ok:true,bankCount:list.length};}
 if(!data||typeof data!=='object'||!/^\d{10}$/.test(String(data.accountNo||'')))return {...result,error:'Unexpected account response format.'};
 return {...result,ok:true,accountLast4:String(data.accountNo).slice(-4),balanceAvailable:data.accountBalance!=null};
 }catch(e){const timedOut=controller?.signal.aborted;const msg=String(e?.message||'');const reason=/illegal invocation|incompatible receiver/i.test(msg)?'FETCH_RECEIVER':/invalid.*header|header.*invalid|invalid character/i.test(msg)?'INVALID_HEADER':/dns|resolve|ENOTFOUND/i.test(msg)?'DNS':/certificate|TLS|SSL/i.test(msg)?'TLS':/network|connect|socket/i.test(msg)?'NETWORK':/invalid.*url|parse.*url/i.test(msg)?'URL':timedOut?'TIMEOUT':'UNCLASSIFIED';console.warn('VFD diagnostic',JSON.stringify({action,stage,reason,errorType:e?.name==='TypeError'?'TypeError':'Error'}));const kind=['TypeError','ReferenceError','SyntaxError','AbortError','TimeoutError','RangeError'].includes(e?.name)?e.name:'Error';return {ok:false,stage,reason,errorType:kind,error:timedOut?'Development API request timed out.':stage==='decode'?'VFD response could not be decoded as JSON.':stage==='setup'?'Request setup failed.':'Development API transport failed; check endpoint, network and runtime.',latencyMs:Date.now()-start};}finally{if(timer!==undefined)clearTimeout(timer);}
}
module.exports={config,run};
