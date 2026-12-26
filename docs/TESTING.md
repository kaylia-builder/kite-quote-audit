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

## Offline browser checks

The CLI and standalone viewer have no runtime dependencies. For browser
tests only, install the pinned development dependency from the repository
root and download Chromium once.

~~~sh
npm ci --prefix browser --ignore-scripts
node browser/node_modules/playwright/cli.js install --only-shell chromium
npm run test:browser
~~~

CI installs Chromium with its Linux dependencies. The test opens the
distributed Compare.html directly at seven widths from 320 to 1440 pixels.
It exercises example and file exports, keyboard access to details, inline
errors, a late file read, reversed and identical inputs, and the position
of actions above 50 changes. It fails on unexpected network requests.

test/policy.test.js checks validation paths, exact atomic amounts, invalid
precision, the uint256 limit and endpoint counts. browser/policy.mjs checks
both networks, import and export of exact prices, rejected imports,
cancelled replacements, incomplete forms, duplicate names, preview and download
agreement, CLI compatibility, draft retention and manual command copying
when the clipboard is unavailable.

After changes to viewer/, shared modules or policy.example.json,
run `npm run viewer` before testing. Include the generated Compare.html
with the source changes.
