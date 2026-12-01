'use strict';
// Self-hosted QR generation: the customer wallet address is NEVER sent to an
// external QR-code website. QRCode vendor is Kazuhiko Arase's MIT implementation.
const QRCode=require('./vendor/QRCode');
const levels=require('./vendor/QRCode/QRErrorCorrectLevel');
function walletQrSvg(address){
  const value=String(address||'');
  if(!/^[A-Za-z0-9]{26,125}$/.test(value)&&!/^0x[0-9a-fA-F]{40}$/.test(value))throw new Error('Invalid receiving address for QR code.');
  const qr=new QRCode(0,levels.M);
  qr.addData(value);
  qr.make();
  const n=qr.getModuleCount(),quiet=4,canvas=n+quiet*2;
  const segments=[];
  for(let y=0;y<n;y++){
    let start=-1;
    for(let x=0;x<=n;x++){
      const on=x<n&&qr.isDark(y,x);
      if(on && start<0)start=x;
      if(!on && start>=0){segments.push(`M${start+quiet} ${y+quiet}h${x-start}v1h-${x-start}z`);start=-1;}
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas} ${canvas}" width="256" height="256" role="img" aria-label="Receiving wallet QR code"><rect width="${canvas}" height="${canvas}" fill="#fff"/><path fill="#101820" d="${segments.join('')}"/></svg>`;
}
module.exports={walletQrSvg};
