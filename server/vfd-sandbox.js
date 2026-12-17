'use strict';
const BASE='https://api-devapps.vfdbank.systems/vtech-wallet/api/v2/wallet2';
const paths={banks:'/bank',account:'/account/enquiry'};
function config(env=process.env){return {mode:'test',enabled:env.VFD_ENABLED==='true'&&env.VFD_MODE==='test'&&env.PAYMENT_MODE==='test',tokenConfigured:!!String(env.VFD_ACCESS_TOKEN||'').trim(),baseUrl:BASE};}
async function run(action,env=process.env,fetcher=fetch){
 const cfg=config(env);if(!cfg.enabled||!cfg.tokenConfigured)return {ok:false,error:'Enable test mode and configure the development access token first.'};
 if(!Object.hasOwn(paths,action))return {ok:false,error:'Unsupported test'};
 const start=Date.now();try{
 const response=await fetcher(BASE+paths[action],{method:'GET',headers:{Accept:'application/json',AccessToken:String(env.VFD_ACCESS_TOKEN).trim()},redirect:'error',signal:AbortSignal.timeout(12000)});
 const result={ok:false,httpStatus:response.status,latencyMs:Date.now()-start};
 if(!response.ok)return {...result,error:'VFD rejected the request. Check development credentials and service permissions.'};
 const body=await response.json();const code=String(body?.status??'');
 result.providerStatus=/^[0-9]{1,4}$/.test(code)?code:null;
 const data=body?.data;
 if(code!=='00'&&!(action==='banks'&&Array.isArray(body)))return {...result,error:'VFD did not report success.'};
 if(action==='banks'){const list=Array.isArray(body)?body:data;if(!Array.isArray(list))return {...result,error:'Unexpected bank directory response format.'};return {...result,ok:true,bankCount:list.length};}
 if(!data||typeof data!=='object'||!/^\d{10}$/.test(String(data.accountNo||'')))return {...result,error:'Unexpected account response format.'};
 return {...result,ok:true,accountLast4:String(data.accountNo).slice(-4),balanceAvailable:data.accountBalance!=null};
 }catch{return {ok:false,error:'Development API request failed or timed out.',latencyMs:Date.now()-start};}
}
module.exports={config,run};
