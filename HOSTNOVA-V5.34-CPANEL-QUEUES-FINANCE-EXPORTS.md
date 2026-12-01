# HostNova v5.34 — Orders and Finance

## Where
Log into your existing private Admin Centre: https://hostnova.world/admin

### cPanel & Payments
The first section is now **cPanel orders & activation queue**. Tabs:
- **Needs activation:** manually verified/paid cPanel orders requiring fulfillment.
- **Awaiting payment:** all other non-activated orders (including unpaid or proof review).
- **Activated:** delivered active cPanel accounts, each collapsed to a compact row with **Manage**.
- **All:** everything in date order.

Click **Manage** to reveal the invoice details, payment review, or editable active cPanel URL/username/password form. Active passwords remain protected and optional on edit. Closing the card hides the form again.

### Finance
Open the **Finance** tab (or Admin Wallet & Earnings).
- Weekly and monthly USD sales snapshots computed from confirmed cPanel payments and registered domain sales.
- Separate visibility into domain payments awaiting registration and approved customer credit top-ups, without counting these as earned revenue.
- **Download CSV** for reconciliation with spreadsheets.
- **Download PDF** for a simple printable monetary activity statement.
- Period choices: this week, this month, all recorded activity. Week starts Monday in Lagos time (UTC+1).
- Export includes client emails and order/invoice identifiers. Store the file securely.

### IMPORTANT accounting limitations
The export is an INTERNAL platform activity statement. It is not a bank-certified statement, not a NOWPayments statement, and not proof of cash in your external wallet. The term "sales less recorded registrar costs" is NOT net profit; supplier hosting costs, exchange/payout fees, refunds and taxes are not accounted for. Pending/paid domain purchases cannot be treated as completed sales until registration. Finance should be reconciled with bank, NOWPayments, Dynadot and independent blockchain evidence.

### Deployment
1. Download complete v5.34 ZIP, extract it, and upload files (not the enclosing folder) to your existing private GitHub repository on the `main` branch. Preserve `public/`, `lib/`, and `test/` directories.
2. Do not add private `.env` or API tokens to GitHub.
3. Commit and verify Render deploys the new commit Live.
4. Test all order tabs, Manage editing and export download while signed in as owner.
5. No new API keys or manual Neon table creation should be needed; the two supporting indexes are built on startup.

### Local checks
Run `npm test` on Node 20+ (network/database not required for unit checks). Production finance balances and download rights should be verified after deployment with your real Neon records.
