# HostNova v5.44.2 — customer checkout copy and notification cleanup

## What customers see
- One short, friendly three-step instruction panel instead of internal notes about prefunding the registrar, low supplier credit, or payment provider integration.
- OxaPay checkout link with plain instructions to choose the right coin/network, pay, and return to track status.
- A subtle blue inline message when invoice generation cannot proceed; users are told what to do, and their cart selection remains saved.

## Preserved protections
- Payment attempts and registrar operations are never marked successful by clicking a button or returning from OxaPay.
- Payment confirmation alone is not proof of registration. Domain Centre tracks the separate registration state.
- Expired invoices, payment failures, underpayments and incorrect networks still require clear feedback; this update changes presentation, not payment security.
- cPanel transactions still use administrator verification, and the all-time accepted USD total remains.

## Upload from v5.44.1
1. Extract `HostNova-v5.44.2-UPDATE-FROM-v5.44.1.zip`.
2. Upload its extracted files into the same folders in your GitHub repository, replacing matching files.
3. Commit changes and redeploy Render. No new environment variables are needed.

If you have not deployed v5.44.1, use the complete ZIP, but first compare against the actual version in your GitHub repository to avoid overwriting newer features.

Important: A successfully generated OxaPay invoice confirms only invoice creation. Actual crypto payment and automatic Dynadot registration must still be tested independently before handling customer orders.
