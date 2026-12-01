# HostNova v5.44 — OxaPay installation and low-price test

## Origin and safety
This is built on **HostNova v5.42.1 complete** (latest full source available to this build). It preserves its all-time verified cPanel payments total. If GitHub contains a newer version, merge instead of overwriting it blindly.

## Merchant configuration (private Render Environment, never GitHub)
- `DOMAIN_PAYMENT_PROVIDER=oxapay`
- `OXAPAY_MERCHANT_API_KEY=` — **create your own** in OxaPay → Merchant Service. This is NOT your ordinary payment link URL or account login password.
- `APP_URL=https://hostnova.world`
- `NODE_ENV=production`
- Keep `DATABASE_URL`, `DYNADOT_API_KEY`, `DYNADOT_SECRET_KEY`, `DYNADOT_MODE=live`, Resend OTP variables and existing administrator config unchanged.
- Keep `NOWPAYMENTS_API_KEY` and `NOWPAYMENTS_IPN_SECRET` until older payment records have finished reconciling. Legacy NOWPayments cPanel/wallet workflows remain separate.
- For a cautious first test keep `ENABLE_DOMAIN_ORDERS=false` and `ENABLE_DOMAIN_LIVE_REGISTRATION=false` until you have verified your Dynadot prepaid balance, OxaPay API merchant permissions and webhook delivery.

## Checkout steps
1. Download/extract the complete ZIP. Upload the extracted **contents** to your GitHub repository root (not the ZIP archive), commit, and let Render deploy. No existing `.env` or secret values should be committed.
2. Render Environment: add the two OxaPay settings above, preserve all existing settings. Redeploy.
3. Log in to `/admin`, run Domain Setup → Test domain connections. Verify the selected gateway shows configured and that Dynadot credit is sufficient.
4. When ready for an actual purchase, configure the two existing live domain flags and enable domain checkout in Admin Centre. A live confirmed payment can spend your Dynadot account credit.
5. Search for a test-priced domain (~$3), provide registrant details, generate an invoice, and open OxaPay hosted checkout. **A successfully created manual Payment Link is not proof the Merchant API Key has invoice permissions.**
6. Test webhook signature and status progression. A verified `Paid` invoice with exact amount and reference is required before a single Dynadot registration attempt.
7. If a payment arrives late or OxaPay reports an uncertain status, investigate it in the Admin Centre instead of re-registering.

## Webhook
API invoice creation automatically sends `callback_url=https://hostnova.world/api/oxapay/webhook`. OxaPay must be able to POST to that public HTTPS address. The handler checks HMAC-SHA512 of **raw JSON** using the Merchant API Key and independently retrieves details from `GET https://api.oxapay.com/v1/payment/{track_id}`; it never trusts a browser's "paid" click.

## What has not been tested
- No merchant credentials were provided or accessed, so the live OxaPay API invoice, webhook arrival, real funds settlement and live Dynadot registration were NOT tested here.
- OxaPay allows some small payment links but actual eligible coins, chain minimums and fees must still be checked on your live Merchant API checkout.
- Old NOWPayments invoices must not be deleted, re-priced or re-created just because the gateway changes.

## Official developer documentation
- https://docs.oxapay.com/api-reference/payment/generate-invoice
- https://docs.oxapay.com/api-reference/payment/payment-information
- https://docs.oxapay.com/webhook
