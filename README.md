# Riya Gollen – Python Code Studio (Security-enabled package)

A responsive, browser-based Python playground and portfolio website with a server-verified human check for the Run button.

## Important security facts

- No public website can be guaranteed 100% hack-proof. Security reduces risk; it cannot eliminate it.
- Python runs in the visitor's browser using Pyodide, not on your web server. This avoids exposing a Python execution server, but visitors can still consume their own device resources.
- Cloudflare Turnstile must be verified by the included Worker. A site key alone in browser code is not security.
- The Worker applies a per-IP limit of 25 successful verified run authorisations per 10 minutes. KV-based limits are approximate under simultaneous requests.
- This does not prove a visitor is a human with certainty, and sophisticated automation can sometimes pass challenges. It makes casual bots and automated abuse harder.
- Never put the Turnstile secret in `script.js` or any public repository. Only the public site key belongs in browser code.

## Step 1 — Create Cloudflare Turnstile keys (free tier available)

1. Sign in to Cloudflare and open Turnstile in the dashboard.
2. Add a widget for your published website hostname (for GitHub Pages, use the hostname such as `riya-codes-stack.github.io`; for a custom domain, use that domain).
3. Choose Managed mode and save.
4. Copy the **Site Key** and **Secret Key**. Keep the Secret Key private.

## Step 2 — Deploy the verification Worker

1. In Cloudflare, create a Worker named `riya-python-studio-guard` and paste the contents of `worker.js`.
2. Create a KV namespace (Workers & Pages → KV), for example `RIYA_STUDIO_RATE_LIMIT`.
3. In the Worker settings, add a KV binding named exactly `RATE_LIMIT` and select that namespace.
4. Add a Worker variable named `ALLOWED_ORIGIN` with the exact origin of the website, without a trailing slash. Example: `https://riya-codes-stack.github.io` (origin only; no repository path).
5. Add a Worker secret named `TURNSTILE_SECRET` and paste the Turnstile **Secret Key**.
6. Deploy the Worker and copy its URL, for example `https://riya-python-studio-guard.YOUR-SUBDOMAIN.workers.dev/verify`.

The included `wrangler.toml.example` is an optional CLI configuration template. Replace the placeholder KV ID and origin before using it. The Cloudflare dashboard setup above is simpler for beginners.

## Step 3 — Add the public settings to the website

Open `script.js` and replace these two placeholders near the top:

- `PASTE_YOUR_TURNSTILE_SITE_KEY_HERE` → your public Turnstile Site Key.
- `https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/verify` → your deployed Worker URL ending in `/verify`.

Do not add the Secret Key to this file. Commit and publish the changes. The Run button stays disabled until the Turnstile check is completed and the Worker approves it.

## Step 4 — Hosting and security headers

The `_headers` file contains security headers for **Cloudflare Pages**. GitHub Pages does not process `_headers`, so these headers will not be active if you continue hosting only on GitHub Pages.

For the included security headers to take effect, import the same GitHub repository into Cloudflare Pages and deploy it as a Pages project. Keep `_headers` in the project root. Set the Worker `ALLOWED_ORIGIN` to the exact Pages/custom-domain origin after publishing. You can also keep the site on GitHub Pages and use the Worker + Turnstile gate; just understand that GitHub Pages will not apply the `_headers` file.

## Additional protections already included

- Server-side Turnstile Siteverify validation (the secret stays on the Worker).
- Origin allowlist on the Worker.
- Per-IP rate limit in Cloudflare KV.
- Client-side cooldown between runs and a 20,000-character code limit (these are usability guardrails, not security boundaries).
- Content Security Policy and browser security headers in `_headers` for Cloudflare Pages.
- Python runs locally in the browser; no public server-side Python shell is exposed.
- Run history remains in the visitor's current tab session only.

## Local preview

The secure Run button will remain disabled until you configure a real Turnstile Site Key and Worker URL. This is intentional fail-closed behaviour. To preview the design, open `index.html`; for the actual security gate, publish the site and configure the Cloudflare services above.

## Feedback

The feedback form opens the visitor's default email application addressed to `ravingollen1@gmail.com`. It does not silently send email. For server-side feedback delivery, add a form service or a dedicated backend with spam protection.

## Existing project links

- Smart Result Calculator: https://riya-codes-stack.github.io/SMART-RESULT-CALCULATOR/
- Physics Revision Hub: https://riya-codes-stack.github.io/physics-revision-hub/
