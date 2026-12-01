'use strict';
const { errorMessage } = require('./core');

function whmReady() {return !!(process.env.WHM_HOST && process.env.WHM_USERNAME && process.env.WHM_API_TOKEN);}
function packageName(slug) { return process.env[`WHM_PACKAGE_${slug.toUpperCase()}`] || ''; }
async function whmCall(functionName, values) {
  if (!whmReady()) throw new Error('WHM is not configured.');
  const host = process.env.WHM_HOST;
  if (!/^[a-z0-9.-]+$/i.test(host)) throw new Error('WHM_HOST must be a hostname, without https:// or a path.');
  const port = Number(process.env.WHM_PORT || 2087);
  if (![2087,443].includes(port)) throw new Error('WHM_PORT must be 2087 or 443.');
  const q = new URLSearchParams({'api.version':'1', ...values});
  const url = `https://${host}:${port}/json-api/${functionName}?${q.toString()}`;
  const response = await fetch(url, {
    headers:{'Authorization':`whm ${process.env.WHM_USERNAME}:${process.env.WHM_API_TOKEN}`},
    signal: AbortSignal.timeout(22000)
  });
  if (!response.ok) throw new Error(`WHM HTTP ${response.status}`);
  const data = await response.json();
  if (Number(data?.metadata?.result) !== 1) throw new Error(`WHM: ${data?.metadata?.reason || 'Operation failed'}`);
  return data;
}
async function createAccount({username, domain, email, planSlug}) {
  const plan = packageName(planSlug);
  if (!plan) throw new Error(`WHM package mapping missing for ${planSlug}.`);
  // WHM may require a password at account creation. The customer opens cPanel via temporary SSO.
  const crypto = require('node:crypto');
  const password = crypto.randomBytes(26).toString('base64url') + '9!aA';
  const result = await whmCall('createacct', {username,domain,contactemail:email,plan,password});
  if (Number(result?.data?.result) === 0) throw new Error(errorMessage(result?.data?.reason || 'WHM did not create the account'));
  return result;
}
async function createCpanelSession(username) {
  const result = await whmCall('create_user_session', {user:username,service:'cpaneld'});
  const raw = result?.data?.url;
  if (!raw) throw new Error('WHM returned no cPanel login link.');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || !/^[a-z0-9.-]+$/i.test(url.hostname)) throw new Error('WHM returned an invalid login link.');
  if (url.hostname !== process.env.WHM_HOST) throw new Error('WHM SSO hostname does not match WHM_HOST; contact support.');
  return url.toString();
}
module.exports = {whmReady, packageName, createAccount, createCpanelSession};
