# HostNova v5.27 — Customer management, Message Centre, 1-hour inactivity

## What changed

**Admin Centre → Users** now displays registered customer accounts with searchable name/email/username, paginated results (25 per page), verification status, registered date, activity counts, and their latest recorded session activity. The **View** button opens that customer's saved cPanel invoices, domain purchases, support tickets, earlier hosting orders, service-credit balance, and an administrator-action audit history. It provides **Sign out all devices**, **Suspend** (reason required), and **Restore** controls. Suspension revokes current sessions, prevents further logins, and does not delete invoices or account history.

**Admin Centre → Message Centre** can send a message privately to one registered customer (choose from the list or enter their exact registered email) or publish to **all customers who had registered as of publication time**. The messages are stored in the database and appear under **Customer dashboard → Messages**. Customers can mark them read. Unread counts are also shown in their dashboard. This version's Message Centre **does not send email, Telegram, SMS, or push**; use the existing support system for replies. Sending messages is restricted to the primary owner (environment-backed administrator).

**Login activity** now uses a **60-minute sliding inactivity window** on both server and browser, instead of 20 minutes. A customer/admin actively browsing or using HostNova stays logged in. Returning from a locked phone or background tab after an hour of inactivity requires login. Clicking Sign out still ends the current session immediately. Each fresh login continues to require the password and new email OTP; saved cPanel invoices are unaffected.

## Deploy via GitHub website

If HostNova v5.26 is currently running, upload the **changed-files ZIP contents** to the root of the existing private GitHub repository, preserving folder paths. GitHub doesn't upload a ZIP as an auto-deployed website: extract it first, upload the extracted files, and commit. Deploy the newest commit on Render. Alternatively use the **complete website ZIP** if doing a full refresh (preserve private `.env` settings in Render and never upload live secrets).

Existing PostgreSQL records remain intact. On application start, schema creation adds the user suspension columns, admin action audit, and message/read tables. Ensure `DATABASE_URL` has permission to run `CREATE TABLE` and `ALTER TABLE` for these migrations. No additional Render keys are needed. An admin login after deployment is required to access the new tabs.

## Test checklist

1. Log in as the owner, open **Admin Centre → Users**, search for a test account, and inspect cPanel/domain activity.
2. Send a direct message to a test account from **Message Centre**, then sign in as that customer and open **Messages**. Mark it read.
3. Send a harmless all-customers announcement; confirm an existing test user sees it, and newly registered users do not see old announcements.
4. Use a second test account to check **Sign out all devices**, **Suspend**, and **Restore**. Do not suspend real paying customers without clear reason.
5. Confirm active use does not trigger an idle logout at 20 minutes; a genuinely inactive test session ends after 60 minutes. Check both customer and admin logins and fresh OTP after sign out.
6. Check that existing cPanel invoices, wallet instructions, and Telegram alerts still work. Do not turn on real Dynadot registration or checkout until separate live payment tests are completed.

This build passes the local automated test suite, but end-to-end tests with your live database, OTP mailer, and admin accounts remain required after deployment.
