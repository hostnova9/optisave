'use strict';
const crypto = require('node:crypto');

function validDomain(text) {
  if (typeof text !== 'string') return false;
  const domain = text.toLowerCase().trim();
  if (domain.length < 4 || domain.length > 253 || !domain.includes('.')) return false;
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some(l => l.length < 1 || l.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(l))) return false;
  return /^(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/.test(labels.at(-1));
}
function emailOkay(email) {
  return typeof email === 'string' && email.length < 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
function makeUsername(domain, orderId) {
  const base = domain.replace(/^www\./,'').split('.')[0].replace(/[^a-z0-9]/g,'').slice(0,6);
  const hash = crypto.createHash('sha256').update(String(orderId)).digest('hex').slice(0,7);
  return ((/^[a-z]/.test(base) ? base : 'web') + hash).slice(0,16);
}
function koboPrice(monthlyKobo, annualKobo, period) {
  if (period === 'monthly') return Number(monthlyKobo);
  if (period === 'yearly') return Number(annualKobo);
  throw new Error('Choose monthly or yearly billing.');
}
function errorMessage(err) { return err?.message ? String(err.message).slice(0,250) : 'Unexpected error'; }
module.exports = {validDomain, emailOkay, makeUsername, koboPrice, errorMessage};
