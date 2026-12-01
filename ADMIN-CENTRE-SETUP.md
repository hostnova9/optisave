# HostNova Owner Access — v5.1

## One login, different pages
Customers and owner both use **http://localhost:3000/#/login**.
After successful login, a customer is sent to **/#/dashboard** and the owner is sent directly to **/admin**.

## Configure owner email and password
Run `SETUP-OWNER-LOGIN.bat` from the extracted project. It asks for the owner email, display name, password and password confirmation. The generated password hash is written to your private `.env`. It does not store your plaintext password.

Restart HostNova, sign out of any existing customer session, open `/#/login`, and use the owner email and password. The admin page must open on `/admin` with its own admin navigation.

If your old session is still open, use a private browser window to check the new login flow. **Do not delete your Neon database.**

Admin credentials must never go in a public GitHub repository. If previously exposed, rotate the password and all impacted API/database credentials.
