(async()=>{
 const auth=await window.adminReady;if(auth.role!=='super_admin'||auth.initialPassword)return;
 const by=id=>document.getElementById(id),form=by('recoveryForm'),out=by('recoveryStatus');
 const fields=['backup','restore','reconcile','access','rollback'];
 const report=()=>({version:'1.75.0-rc.4',exportedAt:new Date().toISOString(),incident:by('incidentType').value,severity:by('incidentSeverity').value,stage:by('incidentStage').value,checks:Object.fromEntries(fields.map(k=>[k,by('recovery-'+k).checked])),notice:'Manual drill record only; no backup or restore performed by this application.'});
 form.addEventListener('submit',e=>{e.preventDefault();const data=report();const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='optisave-recovery-drill-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);out.textContent='Drill report prepared for download. Store securely with supporting evidence.';});
 form.addEventListener('change',()=>{out.textContent=fields.filter(k=>by('recovery-'+k).checked).length+' of '+fields.length+' manual checks marked.'});
})();
