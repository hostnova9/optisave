'use strict';
function normalizeMarkup(value){
  const percent=Number(value);
  if(!Number.isInteger(percent)||percent<0||percent>100)throw new Error('Markup must be a whole percent from 0 to 100');
  return percent;
}
function sellPrice(costCents,percent){
  if(!Number.isSafeInteger(costCents)||costCents<=0)throw new Error('Invalid supplier cost');
  return Math.ceil(costCents*(100+normalizeMarkup(percent))/100);
}
module.exports={normalizeMarkup,sellPrice};
