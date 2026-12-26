# Changelog

## 0.9.0 — 2026-12-26

- Import a saved policy in Compare.html, edit it offline and download a copy.
- Validate imports before replacing a draft. Preserve the draft on errors,
  cancelled replacements and late file reads.

## 0.8.1 — 2026-12-25

- Show milliseconds in snapshot selection and HTML reports so users can
  distinguish captures made within the same second.
- Detect matching capture times and payment terms across JSON formatting,
  key order and endpoint order changes.

## 0.8.0 — 2026-12-24

- Create and review a policy offline in Compare.html. Start with a blank
  form or the public testnet example, then download policy.json.
- Use the same validation and exact token conversion in the editor and CLI.
  Show field errors and atomic amounts while editing up to 50 endpoints.
- Copy a snapshot command and keep the current draft when switching views.
  Add browser tests for policy editing, preview and export.

## 0.7.0 — 2026-12-23

- Identify invalid amounts by payment option. Distinguish currency issues
  from comparable price differences and retain the original issue paths.
- Show unexpected HTTP status codes and both expected and observed token
  decimals. Keep unverified prices hidden.
- Check snapshot files as soon as they are selected. Show capture details,
  warn on identical or reversed inputs and offer an explicit swap.
- Put report actions above the changes and preserve direction warnings
  in exported HTML. Add offline Chromium coverage to CI.

## 0.6.0 — 2026-12-21

- Open Compare.html in a browser to compare local snapshots, try a built-in
  example and save a script-free report.
- Show expected and quoted prices in token units, place failures first and
  keep field paths and raw units under Technical details.
- Preserve confirmed precision differences, reject invalid snapshot dates
  and report invalid policy fields and stdout write failures.

## 0.5.0 — 2026-12-21

- Compare two version 1 snapshots offline with `--compare BEFORE AFTER`.
  Reuse live drift severity and exit codes in JSON and standalone HTML.
- Include two synthetic snapshots for a reproducible review without RPC or API access.

## 0.4.0 — 2026-12-20

- Add standalone HTML reports for policy checks and baseline drift.
- Add a manual GitHub Actions workflow that retains failed audit reports.

## 0.3.0 — 2026-12-19

- Rank baseline changes by severity and report the highest level. Detect
  payment term changes even when the number of offers also changes.
- Save fingerprint snapshots of passing audits with --snapshot.
- Compare live quotes to an earlier baseline with --baseline. Report route,
  chain and payment term changes and fail CI on drift.

## 0.2.0 — 2026-12-18

- Require resource.url to match the full request URL. Missing or mismatched
  resources now fail even when every payment term matches.
- Check offer timeouts and optional metadata containers. Report malformed
  objects at their location instead of listing every missing field.
- Reject non-string policy URLs and empty fragment delimiters.

## 0.1.0 — Initial implementation

- Added policy-based Kite x402 quote checks and RPC chain and token verification.
- Added per-route JSON diagnostics, offline tests and a testnet example.
