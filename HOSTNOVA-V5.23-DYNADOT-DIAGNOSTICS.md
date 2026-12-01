# HostNova v5.23 — Dynadot balance connection diagnostics

The v5.22 Dynadot balance failure was shown as a generic **Unavailable** error, masking the actual category of provider failure. **This is a read-only diagnostics update, not a fix to an unknown provider-side configuration.**

## What changed
- If Dynadot API3 returns 401/403, an unsuccessful result, a network timeout, unexpected JSON, missing USD balance, or rate limiting, HostNova classifies the failure and shows an **actionable safe error category** under **Admin → Domains → Test domain connections**.
- The Render application log records only a reason code and HTTP status; **it does not log the production API key, full request URL, payload, wallet address, or any provider secret**.
- No changes to payments, domain-registration operations, cPanel fulfillment, authentication, or admin controls.

## Testing, without spending money
1. Deploy the changes and verify the deployment succeeded.
2. Open HostNova Admin → Domains → **Test domain connections**.
3. Examine the message under **Dynadot account credit**. If it remains unavailable, use the code in square brackets to diagnose it.
4. Optionally check **Render → HostNova → Logs**, searching for `HostNova Dynadot balance check:`. Only the **reason** and **httpStatus** fields should appear. Hide personal/account information in screenshots.

| Message code | What it means |
|---|---|
| `LEGACY_ACCESS_RESTRICTED` | Dynadot denied access to API3; confirm Render outbound CIDR ranges are allowed for **legacy** API. |
| `API_KEY_REJECTED` | Dynadot did not accept the configured key; verify production credentials in Render. |
| `USD_BALANCE_NOT_RETURNED` | The provider did not return a usable USD balance. |
| `INVALID_BALANCE_RESPONSE` | The provider returned malformed or unexpected response data. |
| `NETWORK_OR_PROVIDER_ERROR` | Connection or supplier error. |
| `LEGACY_API_REJECTED` | Dynadot reported an unsuccessful legacy API request; check permissions and provider support. |
| `RATE_LIMITED` | Too many provider requests. |

Keep `ENABLE_DOMAIN_LIVE_REGISTRATION=false` and domain checkout paused until the **read-only account balance** returns a real number and Dynadot's exact quote works. Do not deposit money to troubleshoot an API error, and do not regenerate production API keys unless provider evidence demands it.
