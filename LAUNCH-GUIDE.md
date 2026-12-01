# HostNova — connect and verify real services

## 1. Keep customer accounts

Use the EXISTING Neon project and branch. Do not reset production tables. Put the current (rotated) connection string once in `DATABASE_URL=...`; use the SSL setting required by your connection URL/provider. Check `/health`. Back up existing data before any deployment. The server creates missing tables without dropping existing ones.

## 2. Owner login

Run `SETUP-OWNER-LOGIN.bat` and enter owner email and password; this writes `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD_HASH` in your LOCAL private `.env`. Do not store an owner plaintext password. Same `/login` as customers. Admin sessions route straight to `/admin` (not customer dashboard).

## 3. Dynadot (domain only)

```
DYNADOT_MODE=live
DYNADOT_API_KEY=<production key>
DYNADOT_SECRET_KEY=<production secret>
DOMAIN_MARKUP_PERCENT=25
```

The supplied `.env.example` has blank placeholders. Run `CHECK-DYNADOT-CONNECTION.bat` to test the READ-ONLY API. The server uses REST v2 for search and signed POST registration (HMAC-SHA256/Base64). Domain prices are fetched and then confirmed again before an invoice. Customer checkout does not accept a fabricated client-side price. The 25% markup is paid within the customer sale price; Dynadot charges its wholesale registration cost separately to HostNova's Dynadot balance.

## 4. NOWPayments (ONLY domain checkout)

Configure a merchant payout wallet in NOWPayments; obtain the merchant API key and IPN secret privately:
```
NOWPAYMENTS_API_KEY=<key>
NOWPAYMENTS_IPN_SECRET=<ipn secret>
```

Use public HTTPS `APP_URL=https://hostnova.world`; callback: `https://hostnova.world/api/crypto/webhook`.
- Customer's domain invoice is in USD, with coin/network and fixed provider payment address.
- Customers may open `My Domain Purchases`, check payment and open the printable `Invoice`.
- Payment is marked paid **only after** HostNova fetches NOWPayments `GET /payment/{id}` and matches reference, provider ID, coin and USD amount. Webhook HMAC SHA-512 is checked. `finished` is the accepted completion status. Missing webhooks can be reconciled by the periodic recovery checker.
- Registrations are attempted once; an uncertain Dynadot outcome becomes `needs_review`, not a blind second purchase. The admin must reconcile with Dynadot before marking it registered.
- Funds received from NOWPayments do NOT automatically fund Dynadot wholesale account. Pre-fund your registrar account independently. Ensure margins cover payment fees, taxes and disputes.

## 5. Resend OTP and reset

First verify hostnova.world in your Resend account and set its required DNS entries at Namecheap. Then add:
```
RESEND_API_KEY=<key>
EMAIL_FROM="HostNova <verify@hostnova.world>"
EMAIL_OTP_SIGNING_KEY=<long random secret, at least 32 characters>
EMAIL_OTP_ENABLED=true
```

Customer registration → authenticated Verify Email page → click Send code → enter six-digit code. The code is delivered by the real Resend API, expires in 10 min, has a 60 sec resend cooldown and five verification attempts. Login offers Forgot Password with its own six-digit email reset code. The Admin owner account cannot be reset this way.

## 6. cPanel hosting — separate financial route

Set monthly package rates and deposit receiving wallets inside the Admin Centre. Enable direct payments only after confirming the address network and on-chain-verification process. cPanel invoice/activation remains HostNova-controlled; it does not call NOWPayments or Dynadot.

## 7. Actual launch gate

Keep `ENABLE_DOMAIN_ORDERS=false` and `ENABLE_DOMAIN_LIVE_REGISTRATION=false` until ALL services above have been tested on the public HTTPS website. For an explicit production release with correct provider setup only, change both to `true` and restart. The Admin Centre reports integration configuration under **Live service readiness**. A green configuration indicator alone does not prove live payments work.

## 8. Verification checklist

1. New customer gets registration + email code; unverified customer cannot enter protected dashboard or purchase a domain.
2. Wrong password fails; customer cannot call admin endpoints; owner login routes to `/admin`; logout invalidates session.
3. Verify real Dynadot exact-name price (first year + renewal) and availability with a non-premium name.
4. Create a payment on the production site for a low-cost non-premium test domain; verify NOWPayments invoice values and public HTTPS webhook.
5. Verify one signed `finished` callback plus a second duplicate callback: only one paid order/registration is created.
6. Confirm Dynadot has charged your own funded account once and domain is actually listed there; only then does HostNova show Registered.
7. Confirm receipt and domain in the customer's dashboard; reconcile any `needs_review` order without making a second blind registration.
8. Confirm monthly cPanel invoice uses YOUR admin-configured wallet, Pending after independent verification, Active only after you deliver the credentials.

Do not promise customers automated domain delivery until steps 3–7 succeed on a real registered domain.
