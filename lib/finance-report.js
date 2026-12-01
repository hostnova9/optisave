'use strict';
// HostNova owner-only finance export helpers. All figures are USD cents.
// Africa/Lagos does not observe DST (UTC+01:00).
const HOUR=3600000;
const ALLOWED_PERIODS=Object.freeze(['week','month','all']);
function periodRange(period='month',now=new Date()){
 if(!ALLOWED_PERIODS.includes(period))throw Object.assign(new Error('Choose week, month or all for the statement period.'),{status:400});
 const local=new Date(now.getTime()+HOUR);
 const y=local.getUTCFullYear(),m=local.getUTCMonth(),d=local.getUTCDate();
 let start=null;
 if(period==='month')start=new Date(Date.UTC(y,m,1)-HOUR);
 if(period==='week'){
  const monday=d-((local.getUTCDay()+6)%7);
  start=new Date(Date.UTC(y,m,monday)-HOUR);
 }
 return {period,start,end:new Date(now.getTime()+1000),timezone:'Africa/Lagos'};
}
function safeCSV(value){
 let t=String(value??'').replace(/\u0000/g,'');
 if(/^[\s\u200B]*[=+@-]/.test(t))t="'"+t; // Prevent spreadsheet formula injection.
 return '"'+t.replace(/"/g,'""')+'"';
}
function statementCSV(rows,{period,start,end}={}){
 const lines=[['HostNova financial activity statement'],['Period',period||'all'],['From (UTC)',start?start.toISOString():'Beginning'],['Generated at (UTC)',new Date().toISOString()],['Note','Internal management report, not a bank statement. Confirm crypto settlements and fees with providers.'],[],['Date (UTC)','Type','Reference','Description','Customer email','Gross USD','Supplier cost USD','Fee USD','Estimated margin USD','Status']];
 for(const r of rows){
  const financial=r.entry_type==='cpanel_payment'||r.entry_type==='domain_registration';
  const dollars=n=>(Number(n||0)/100).toFixed(2);
  lines.push([new Date(r.recorded_at).toISOString(),r.entry_type,r.reference||'',r.description||'',r.customer_email||'',dollars(r.gross_cents),financial?dollars(r.supplier_cost_cents):'', 'Not tracked', financial?dollars(Number(r.gross_cents||0)-Number(r.supplier_cost_cents||0)):'',r.status||'']);
 }
 return '\uFEFF'+lines.map(l=>l.map(safeCSV).join(',')).join('\r\n')+'\r\n';
}
function sumMoney(rows){return rows.reduce((out,r)=>{
 const n=Number(r.gross_cents||0);
 if(r.entry_type==='cpanel_payment'){out.cpanel_cents+=n;out.sales_cents+=n;}
 if(r.entry_type==='domain_registration'){out.domain_cents+=n;out.sales_cents+=n;out.cost_cents+=Number(r.supplier_cost_cents||0);}
 if(r.entry_type==='domain_paid_pending')out.pending_domain_cents+=n;
 if(r.entry_type==='customer_credit_topup')out.credit_topups_cents+=n;
 return out;
},{cpanel_cents:0,domain_cents:0,cost_cents:0,sales_cents:0,pending_domain_cents:0,credit_topups_cents:0});}
function pdfEscape(s){return String(s??'').replace(/[^\x20-\x7E]/g,'?').replace(/[()\\]/g,'\\$&');}
function financePDF(rows,{period,generatedAt=new Date()}={}){
 // Dependency-free, paginated letter-size management report (selectable text).
 const totals=sumMoney(rows);const money=c=>(Number(c||0)/100).toFixed(2);
 const pages=[];const perPage=31;
 for(let i=0;i<Math.max(rows.length,1);i+=perPage){
  const chunk=rows.slice(i,i+perPage);const lines=[
   {y:760,size:20,value:'HostNova | Financial Activity Statement'},
   {y:735,size:10,value:'Period: '+(period||'all')+'    Generated: '+generatedAt.toISOString().slice(0,19)+' UTC'},
   {y:716,size:9,value:'Internal management report (USD) - NOT a bank statement.'},
  ];
  if(i===0){lines.push(
   {y:690,size:10,value:'Confirmed/fulfilled sales: $'+money(totals.sales_cents)+'   (cPanel: $'+money(totals.cpanel_cents)+', Domains: $'+money(totals.domain_cents)+')'},
   {y:674,size:10,value:'Registrar costs: $'+money(totals.cost_cents)+'   Less recorded supplier cost: $'+money(totals.sales_cents-totals.cost_cents)},
   {y:658,size:9,value:'Unfulfilled paid domains: $'+money(totals.pending_domain_cents)+'   Customer credit received: $'+money(totals.credit_topups_cents)}
  );}
  lines.push({y:632,size:8.5,value:'Date (UTC)   Type                       Reference                  Gross USD Cost USD  Status'});
  chunk.forEach((r,idx)=>{
   const date=new Date(r.recorded_at).toISOString().slice(0,10);
   const type=String(r.entry_type).slice(0,26).padEnd(26);
   const ref=String(r.reference||'').slice(0,25).padEnd(25);
   const line=date+'  '+type+' '+ref+' '+money(r.gross_cents).padStart(9)+' '+money(r.supplier_cost_cents).padStart(8)+'  '+String(r.status||'').slice(0,13);
   lines.push({y:612-idx*17,size:7.7,value:line});
  });
  lines.push({y:38,size:8,value:'Fees, taxes, refunds and external payout records require independent reconciliation.   Page '+(pages.length+1)});
  pages.push(lines);
 }
 const objects=[];
 const add=o=>{objects.push(o);return objects.length;};
 const catalog=add('');const pagesObj=add('');const font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
 const refs=[];
 for(const lines of pages){
  const stream=lines.map(l=>'BT /F1 '+l.size+' Tf 40 '+l.y+' Td ('+pdfEscape(l.value)+') Tj ET').join('\n');
  const streamBuf=Buffer.from(stream,'utf8');
  const content=add('<< /Length '+streamBuf.length+' >>\nstream\n'+stream+'\nendstream');
  const page=add('<< /Type /Page /Parent '+pagesObj+' 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 '+font+' 0 R >> >> /Contents '+content+' 0 R >>');
  refs.push(page+' 0 R');
 }
 objects[catalog-1]='<< /Type /Catalog /Pages '+pagesObj+' 0 R >>';
 objects[pagesObj-1]='<< /Type /Pages /Count '+refs.length+' /Kids ['+refs.join(' ')+'] >>';
 let out='%PDF-1.4\n';const offsets=[0];
 objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(out,'utf8'));out+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
 const xref=Buffer.byteLength(out,'utf8');out+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
 offsets.slice(1).forEach(o=>{out+=String(o).padStart(10,'0')+' 00000 n \n';});
 out+='trailer\n<< /Size '+(objects.length+1)+' /Root '+catalog+' 0 R >>\nstartxref\n'+xref+'\n%%EOF';
 return Buffer.from(out,'utf8');
}
module.exports={periodRange,statementCSV,sumMoney,financePDF};
