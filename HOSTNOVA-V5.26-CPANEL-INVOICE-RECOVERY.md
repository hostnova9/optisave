# HostNova v5.26 — Resume cPanel invoices after logout

This release addresses interrupted manual cPanel checkout. An unpaid invoice is saved in PostgreSQL on creation and remains owned by the customer account, even if the 20-minute inactivity timer ends their session while they are paying from a wallet app.

## Customer flow
1. Choose Bulletproof cPanel ($30/month) or Bulletproof cPanel + Extra IP ($45/month); create your invoice.
2. HostNova stores the invoice reference, USD amount, selected payment network and wallet address against the authenticated user ID.
3. If the customer signs out or the session expires, the invoice is **not deleted**. The next login still uses email OTP.
4. When the customer returns, the cart dock shows "saved cPanel invoice(s)". Open **View cart → Pay this invoice** or **Review & checkout → Saved cPanel invoices** to reopen the original wallet QR and payment details.
5. If the transfer was made while away, enter the genuine transaction hash. The invoice becomes **Payment submitted — pending admin verification**; it never becomes automatically paid just because the customer clicked Done.
6. Only the owner can verify on-chain payment and manually deliver cPanel credentials. After payment is confirmed the invoice disappears from the *unpaid* cart but remains in **My cPanel services** and order history.

## Implementation/security
- Uses existing authenticated GET `/api/manual-cpanel/orders` (filtered by user_id). No new public endpoint, no new tables, no payment/OTP environment variables.
- Avoids duplicate new invoices by returning a prior unpaid invoice when the user orders the same desired name and package again.
- New selection drafts (plan ID + period only) persist per user in browser localStorage. **Invoice values and wallet details are always loaded from the server.**
- Existing unpaid invoices are shown independently from unsent cart selections. Multiple invoices are listed separately so each can be reviewed.
- Preserves the existing rolling 20-minute inactivity logout and email OTP on every login. Backend order data persists across browsers; draft selections persist only in the same browser.
- Retains Telegram cPanel alerts and the separate NOWPayments→Dynadot domain purchase flow. No live transaction was attempted as part of this update.

## Deployment
- For a GitHub repository running v5.25, upload the contents of `HostNova-v5.26-CHANGED-FILES-FROM-v5.25.zip` to the matching root paths, commit, and let Render deploy.
- Or upload the full project zip into a clean working folder. Do not replace or delete your Neon database or Render environment variables.
- Test: create an unpaid cPanel invoice without transferring crypto; logout; sign in with password and fresh email OTP; open View cart and verify the *same* invoice reference, USD amount, network, and QR/wallet. After a legitimate payment proof, confirm the invoice is pending owner review and is not shown as paid.
- Avoid testing with real money until manually confirming the receiving wallet and network details.
