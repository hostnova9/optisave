(()=>{
 let queue=Promise.resolve();
 function show(message,kind='info',input=false){
 const task=()=>new Promise(resolve=>{
 const d=document.createElement('dialog');d.className='opti-unified-dialog';d.setAttribute('aria-labelledby','opti-dialog-title');
 const icon=document.createElement('div');icon.className='opti-alert-icon';icon.textContent=kind==='success'?'✓':kind==='error'?'!':kind==='confirm'?'?':'i';
 const h=document.createElement('h2');h.id='opti-dialog-title';h.textContent=kind==='success'?'Successful':kind==='error'?'Attention required':kind==='confirm'?'Please confirm':'OptiSave';
 const p=document.createElement('p');p.textContent=String(message??'');d.append(icon,h,p);
 let field;if(input){field=document.createElement('input');field.type=/PIN/i.test(message)?'password':'text';field.autocomplete='off';field.setAttribute('aria-label',String(message));if(field.type==='password'){field.inputMode='numeric';field.maxLength=4;}d.append(field);}
 const actions=document.createElement('div');actions.className='opti-alert-actions';const yes=document.createElement('button');yes.type='button';yes.textContent=kind==='confirm'?'Confirm':'OK';const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.className='opti-alert-cancel';if(kind==='confirm'||input)actions.append(cancel);actions.append(yes);d.append(actions);document.body.append(d);
 let done=false;function finish(v){if(done)return;done=true;d.close();d.remove();resolve(v);}
 const negative=input?null:false;yes.onclick=()=>finish(input?field.value:true);cancel.onclick=()=>finish(negative);d.addEventListener('cancel',e=>{e.preventDefault();finish(negative)});d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(negative)}});d.showModal();(field||((kind==='confirm')?cancel:yes)).focus();
 });const result=queue.then(task);queue=result.catch(()=>{});return result;
 }
 window.optiAlert=(m)=>show(m,/successfully|deposit confirmed|plan created/i.test(String(m))?'success':/failed|invalid|insufficient|unable|error/i.test(String(m))?'error':'info');
 window.optiConfirm=m=>show(m,'confirm');window.optiPrompt=m=>show(m,'confirm',true);
 window.alert=window.optiAlert;
})();
