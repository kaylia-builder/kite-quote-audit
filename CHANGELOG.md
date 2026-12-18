# Changelog

## 0.2.0 — 2026-12-18

- Require resource.url to match the full request URL. Missing or mismatched
  resources now fail even when every payment term matches.
- Check offer timeouts and optional metadata containers. Report malformed
  objects at their location instead of listing every missing field.
- Reject non-string policy URLs and empty fragment delimiters.

## 0.1.0 — Initial implementation

- Added policy-based Kite x402 quote checks and RPC chain and token verification.
- Added per-route JSON diagnostics, offline tests and a testnet example.
