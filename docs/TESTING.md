# Verification and deployment

Use Node 22.12+ and run npm test and npm run build. The first runs offline
unit and integration fixtures for input bounds, precision, offer order,
chain drift, resource mismatches, invalid offer timeouts, metadata types,
oversized headers, bad base64, invalid UTF-8, malformed JSON, timeout
isolation and CLI errors. The second checks JS syntax and previews the
npm distribution. No transpiler is needed. CI runs both without accessing payment services.

Deploy by checking out a reviewed revision in a Node runner, supplying a
trusted policy outside the checkout and running
`node src/cli.js /absolute/path/to/policy.json`. Retain stdout and the
exit status. Never run untrusted PR policies against internal networks.
For a live smoke test follow the README. No listening service is needed.

On timeout check outbound HTTPS and RPC availability. On decimals mismatch
verify the chain and contract independently before changing policy. On
HTTP 200 check whether the endpoint is still paywalled. On amount drift
compare the advertised atomic units to the agreed token price.

test/snapshot.test.js checks route membership, field drift, reordered
offers and invalid baselines. Its CLI test injects a fake fetch into child
processes and verifies file creation, overwrite refusal and exit codes.
For a live comparison use the release commands in [the developer guide](CLI.md)
and inspect both ok and changes.
Severity tests cover mixed fields, additional offers with changed receivers,
duplicate offers, timeout frequency and the CLI summary for stable and
changed quotes.

test/offline.test.js runs the CLI with a fetch guard and an invalid live
timeout. It checks both comparison directions, metadata redaction, stable
terms, malformed input, file permissions and overwrite protection. To check the CLI manually, run
`node src/cli.js --compare examples/before.json examples/after.json --html demo.audit.html`.
Expect exit 1 and three changes. The HTML should show the two snapshot times and no live
verification results.


Open Compare.html directly in a browser at desktop and phone widths. Try the
example, save it, and confirm the exported file retains its example label.
Compare before.json against itself and then against after.json. Check the
invalid-file message using policy.example.json. Confirm keyboard access to
technical details, no horizontal scrolling, and no HTTP requests. Run
`npm run viewer` when changing the viewer, then `npm test` and `npm run build`.
