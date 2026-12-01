'use strict';
// Shared validation for monthly cPanel invoices. Server performs an authenticated
// provider GET before calling this; never trust customer-supplied transaction text.
function providerPaymentMatches(invoice, remote) {
  if (!invoice || !remote || !invoice.payment_provider_id || !invoice.invoice_reference) return false;
  return String(remote.payment_id) === String(invoice.payment_provider_id)
    && remote.order_id === invoice.invoice_reference
    && String(remote.pay_currency || '').toLowerCase() === invoice.pay_currency
    && String(remote.price_currency || '').toLowerCase() === 'usd'
    && Number.isFinite(Number(remote.price_amount))
    && Math.round(Number(remote.price_amount) * 100) === Number(invoice.usd_cents);
}
function isConfirmed(status) { return String(status || '').toLowerCase() === 'finished'; }
function invoiceCanBeDelivered(status) { return ['pending','active','waitlist','ready'].includes(status); }
module.exports = {providerPaymentMatches,isConfirmed,invoiceCanBeDelivered};
