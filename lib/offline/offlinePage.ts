// The CSP of public/offline.html: its one inline script by hash, nothing from elsewhere.
// tests/components/offline-page.test.ts fails when the script and the hash differ.
export const OFFLINE_PATH = "/offline.html";
export const OFFLINE_SCRIPT_HASH = "sha256-ya9wgNhPAf3uc6MHzPTkKLiuM+mDMUWMr+XiADrpR7A="; // pragma: allowlist secret

export const OFFLINE_CSP = [
  "default-src 'none'",
  `script-src '${OFFLINE_SCRIPT_HASH}'`,
  "style-src 'unsafe-inline'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");
