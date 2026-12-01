 'use strict';

/**
 * Accept standard admin-entered cPanel addresses. If no scheme is given,
 * safely use HTTPS as the default; explicitly requested HTTP stays HTTP.
 * Always store an absolute, validated HTTP(S) URL so customer links and
 * transactional email messages work even if the admin enters www.example.com.
 */
function normalizeCpanelLoginUrl(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw || raw.length > 280) throw new Error('Enter a cPanel link of up to 280 characters.');
  // Prevent whitespace, backslash, protocol-relative tricks and ambiguous URLs.
  if (/[\s\\\u0000-\u001f\u007f]/.test(raw) || raw.startsWith('//')) {
    throw new Error('Enter a normal website address, without spaces or backslashes.');
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) {
    throw new Error('Only http:// and https:// cPanel links are supported.');
  }
  if (/^https?:/i.test(raw) && !/^https?:\/\//i.test(raw)) {
    throw new Error('Use http:// or https:// followed by the server address.');
  }
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url;
  try { url = new URL(candidate); }
  catch { throw new Error('Enter a valid cPanel login address, such as www.example.com or http://example.com:2082.'); }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password ||
      (!url.hostname.includes('.') || url.hostname.endsWith('.') || url.hostname.includes('..')) || url.href.length > 280) {
    throw new Error('Use a valid cPanel website address without embedded usernames or passwords.');
  }
  return url.href;
}

module.exports = {normalizeCpanelLoginUrl};
