# HostNova v5.44.1 OxaPay invoice-response fix

The OxaPay API sometimes returns `error: {}` with HTTP 200 and status 200 for a successful invoice. Version 5.44 treated the empty object as a failure. This update checks for nonempty error details only. It also includes a regression test for the expected successful response and rejects populated errors.

## Installation
Upload the extracted v5.44.1 files over v5.44, preserving folders. Do not upload the ZIP as a website file. Keep all existing Render environment variables, including legacy NOWPayments credentials, and add your private `OXAPAY_MERCHANT_API_KEY` if not already configured.

## Merchant configuration
Callback: `https://hostnova.world/api/oxapay/webhook`
Return: `https://hostnova.world/#/domains`
Both verified against server.js source.

## Security and verification
This does not prove merchant approval or payment settlement. First test hosted invoice generation with a $3 domain; only an independently verified Paid status can start a Dynadot registration. Do not expose your Merchant API Key in GitHub or screenshots.
