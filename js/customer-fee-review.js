window.reviewCustomerFee=async function(kind,amount,planId){
 const {quote:q}=await OptiSaveAPI.feePreview(kind,amount,planId);
 if(!q)return {accepted:true,quote:null};
 const money=n=>(n/100).toLocaleString('en-NG',{style:'currency',currency:'NGN'});
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='opti-unified-dialog opti-fee-dialog';d.setAttribute('aria-labelledby','opti-fee-title');
  const title=document.createElement('h2');title.id='opti-fee-title';title.textContent='Review '+kind.toLowerCase();d.append(title);
  const rows=document.createElement('div');rows.className='opti-fee-rows';
  for(const [label,value] of [['Transaction amount',money(q.gross)],[q.simulation?'Proposed fee (simulation)':'Test service fee',money(q.fee)],['Projected net',money(q.net)],['Actual fee charged',money(q.actualFee||0)],['Actual transaction amount',money(q.gross-(q.actualFee||0))]]){
   const r=document.createElement('div');r.className='opti-fee-row';const a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=value;r.append(a,b);rows.append(r);
  }d.append(rows);
  const note=document.createElement('p');note.textContent=q.simulation?'Test preview only. No service fee will be deducted.':'Test funds only. The fee is deducted from the gross amount.';d.append(note);
  let settled=false;const finish=ok=>{if(settled)return;settled=true;d.close();d.remove();resolve({accepted:ok,quote:q});};
  const actions=document.createElement('div');actions.className='opti-alert-actions';
  for(const [label,ok] of [['Cancel',false],['Continue',true]]){const b=document.createElement('button');b.type='button';b.textContent=label;if(!ok){b.className='opti-alert-cancel';b.autofocus=true;}b.onclick=()=>finish(ok);actions.append(b);}d.append(actions);
  d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});d.addEventListener('close',()=>finish(false));
  let outside=false;const isOutside=e=>{const r=d.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
  d.addEventListener('pointerdown',e=>{outside=e.target===d&&isOutside(e);});d.addEventListener('click',e=>{if(outside&&e.target===d&&isOutside(e))finish(false);outside=false;});
  document.body.append(d);d.showModal();
 });
};
