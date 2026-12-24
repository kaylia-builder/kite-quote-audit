# Architecture

In live mode the CLI reads a trusted local policy once. The editor and CLI
share `inspectPolicy` in src/policy.js. It returns field errors and uses BigInt
to compute atomic amounts for valid prices even when other fields are blank.
The editor previews and downloads the same JSON only after validation succeeds.
In src/audit.js, `compile` rejects any policy error before network access.
The network map pins testnet to rpc-testnet.gokite.ai and mainnet to
rpc.gokite.ai. src/network.js performs two sequential read-only RPC calls
then probes each route once. It limits RPC bodies to 8192 bytes and encoded
challenges to 16384 characters. It discards GET bodies. compare returns
field paths without logging raw headers or URLs. An unavailable RPC still
allows route diagnostics, with an overall failed status.

Develop locally by changing the pure comparison rules first, adding a
fixture in test/audit.test.js, then running npm test and npm run build.
The injected fetch function separates offline fixtures from the real CLI.

Snapshot mode observes the same decoded challenge used by compare. No
additional requests are made. src/snapshot.js stores SHA-256 fingerprints
of the resource URL and sorted distinct per-field values for scheme, network,
asset, payTo, amount and maxTimeoutSeconds. Addresses are lowercased.
A separate digest preserves repeated timeout values when counts match.
A passing single-policy baseline fixes all offer terms except timeout,
so sorting preserves the relevant differences across reordered offers.
Extra metadata and extensions are outside the comparison. Fingerprints
support equality checks only. Protect the baseline from unauthorized edits.

src/comparison.js validates and compares two snapshots locally. Both modes use
`compareTerms` to match routes by name and classify field changes. Live
observations can lack fingerprints when a probe fails, producing an
`unavailable` change for an existing route. New names are classified as
`added` even if their first probe fails. The failed probe still fails the audit. Saved snapshots require complete fingerprints.
The offline renderer receives summary fields and changes only. It omits
live verification results because no checks were made against a service.


## Report and viewer

src/html.js renders plain-language findings and a collapsed technical section.
Token display uses string slicing, preserving the precision of the original
integer amounts. The report hides converted values if chain verification
fails. The JSON exit decision remains independent of presentation.

Run `npm run viewer` to regenerate Compare.html after editing viewer/ or
the shared comparison, policy and rendering modules or policy.example.json.
The build embeds the modules, synthetic snapshots and a validated testnet
policy so the file runs directly from disk. No server,
local storage or remote scripts are needed. The page reads only user-selected
files. Its content security policy blocks network requests. Saved reports
contain no scripts. CI checks that the committed viewer matches its sources.
