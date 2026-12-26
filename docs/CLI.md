# Developer guide

## Run a live check

Use Node.js 22.12+ with npm. No dependencies need installing. Use a fresh
filename for each output. For a quick overview run `node src/cli.js --help`.

~~~sh
cp .env.example .env
cp policy.example.json policy.json
npm run audit:quotes -- policy.json --html quotes.audit.html
~~~

This queries Kite testnet and two QuakePay routes over HTTPS. QuakePay is an
external demonstration target. To test a failure, set only the first price
to "0.02" in your copy. If the service still quotes "0.01", expect exit 1
and `accepts[0].amount`. Run the CLI directly for machine-readable stdout.

For a release check, capture an approved snapshot, then run the baseline
command after deployment. To compare two saved files offline, save another
passing audit with a fresh filename and run the last command.

~~~sh
node src/cli.js policy.json --snapshot before.snapshot.json
node src/cli.js policy.json --baseline before.snapshot.json --html release.audit.html
node src/cli.js policy.json --snapshot after.snapshot.json
node src/cli.js --compare before.snapshot.json after.snapshot.json
~~~

Use trusted URLs only. One asset and receiver per policy. Mainnet is configurable
but has not been live-tested. The audit does not follow redirects, sign payments,
validate settlement or test paid content. The manual [Live quote report](../.github/workflows/report.yml)
workflow retains the public example report for seven days, including on audit
failure. Run it only on trusted revisions. Push and PR checks run offline.

## Policy and responses

Run `node src/cli.js policy.example.json` from the root. The npm wrapper
also reads an optional .env file. KITE_TIMEOUT_MS is a per-request integer
from 100 to 60000, default 12000. Each route gets a separate timeout.

To build a policy locally, open [Compare.html](../Compare.html) and choose
**Create policy**. **Load testnet example** fills in the public QuakePay
settings. Check the atomic units for each price and expand **Review policy.json**
before downloading. The editor checks the format offline. Verify addresses,
token precision and prices with a trusted source. Switching views keeps your
draft in memory. Download it before reloading or closing the page.

Use **Import policy** to reopen a trusted JSON policy up to 1 MiB.
The editor validates it locally before asking to replace a draft. It rejects
unknown fields and URLs with line breaks or surrounding whitespace to avoid
losing data. An invalid file or a cancelled replacement leaves the draft
intact. Download a new copy to save edits. The original file stays unchanged.

Save the download as `policy.json` in the repository root and run the copied
command there. Use a fresh path such as `after.snapshot.json` for a second
capture. Keep the same endpoint names across checks.

For manual editing, start with policy.example.json. Set network to eip155:2368
(testnet) or eip155:2366 (mainnet). Set asset and payTo to nonzero 20-byte
hex addresses, decimals to an integer from 0 to 36. Provide 1–50 routes.
Names must be unique and contain 1–48 ASCII letters, digits, underscores
or hyphens. Use HTTPS URLs without embedded credentials or fragments.
Prices are positive token strings such as "0.01", within uint256 after
conversion. Exponents, rounding and excess fractional digits are rejected.
Use independently verified addresses. Never include secrets in URLs.

Starting in 0.2.0, the quote's resource.url must be a string identical to
the request URL produced by JavaScript's new URL(policyRoute.url).href.
The audit compares the returned string as supplied. A missing URL, a
different path, reordered query parameters or a different encoding fails
with the issue `resource.url`. The report omits both URLs. The auditor
never requests the URL supplied by a quote.

The strict audit policy requires a JSON object for the challenge and for
each entry in the non-empty accepts array. A malformed object produces
`challenge` or `accepts[i]`. Each maxTimeoutSeconds must be a positive
safe integer in seconds, independent of the local KITE_TIMEOUT_MS setting.
Optional top-level extensions and per-offer extra must be objects. The
audit does not validate their internal, scheme-specific fields.

Example of a single-route failure with a changed receiver in the second offer:

~~~json
{"ok":false,"network":"eip155:2368","chain":{"chainId":"0x940","decimals":18},
 "results":[{"name":"recent","expectedAtomic":"10000000000000000","issues":["accepts[1].payTo"]}]}
~~~

On an amount mismatch, `quotedAtomic` lists distinct, canonical uint256 strings
for the configured network and token. An empty list means no comparable amount
was available. Each entry in `amountIssues` identifies a failing amount
by its zero-based offer `index` and a `reason`.

| Reason | Meaning |
| --- | --- |
| `invalid` | The amount is absent or fails the canonical uint256 format. |
| `currency` | The amount differs and uses another network or asset. |
| `mismatch` | The amount differs in the configured currency. The entry includes its `quotedAtomic` string. |

The HTML uses one-based option numbers. If option 1 matches and option 2
has an invalid amount, the row flags option 2 and shows a dash for the
missing price. Technical details retain valid atomic values. The original
`issues` paths and exit decisions still apply.

An unexpected HTTP response includes numeric `httpStatus` alongside the
original error. Check payment settings after a 200, the endpoint after a
404, and service availability after a 503. A timeout has no HTTP status.

When a valid on-chain precision differs, `chain.decimals` records
the observed value and `chain.expectedDecimals` records the configured value.
The audit still fails. A confirmed change from the baseline is critical.

Exit 0 means all checks passed. Exit 1 means drift or unavailable evidence.
Inspect chain.error and each route's error or issues. Indexes start at zero.
Exit 2 indicates invalid invocation, unreadable file or invalid configuration.
Only an HTTP 402 with a canonical standard base64 UTF-8 JSON header is supported.

## Snapshots

Append either `--snapshot FILE` or `--baseline FILE` after the policy path.
Without either flag the live report format is unchanged.

- Snapshot mode creates a new file only after every check passes. Existing
  files are never overwritten. Choose a private path such as before.snapshot.json.
- Baseline mode reads a trusted version 1 snapshot before network access.
  It adds a changes array to stdout. An empty array means no observed changes.
  Always check ok too, since RPC failures can leave chain metadata unavailable.
- Exit 1 indicates policy failure, unavailable evidence or drift. Exit 2
  includes malformed snapshots, unsupported versions and file write errors.

Routes match by policy name. A rename appears as removed and added. Other
statuses are unavailable (no comparable offer list), countChanged (offer
counts and changed fields), and changed (field names for equal
offer counts). Network and decimal changes appear as top-level field entries.
Example when only one timeout changed:

~~~json
{"highestSeverity":"low","changes":[{"name":"recent","status":"changed","fields":["maxTimeoutSeconds"],"severity":"low"}]}
~~~

For an intentional change, review the new policy and observed response,
then save to a new filename and update your CI baseline reference.
Keep snapshots private. Names, timestamps, network, decimals and counts
are visible, and predictable hashed values can be guessed.

### Baseline severity

| Severity | Change |
| --- | --- |
| critical | Receiver, asset, network, scheme or token decimals |
| high | Amount, resource URL, removed route or unavailable quote |
| medium | Added route or changed offer count |
| low | Offer timeout |

Each change takes the highest applicable level. When counts differ, fields
lists differences in distinct values, so adding a duplicate alone is medium.
Adding an offer with a different receiver is critical. With equal counts,
timeout frequency changes also count. Offer order is ignored.

highestSeverity is the maximum across changes, or null for an empty list.
It covers baseline differences only. Always use ok or the exit code for
CI because a policy or RPC error can fail an audit without any drift.
All severities fail the comparison.

## Offline comparison

~~~sh
node src/cli.js --compare BEFORE AFTER [--html FILE]
~~~

Supply two trusted version 1 snapshots created with `--snapshot`. Capture times
must use the UTC format written by the CLI, including milliseconds. The first
is the baseline regardless of timestamps. Argument order determines which
routes are added or removed. Route order and capture times do not affect
drift. No policy, timeout setting, RPC or HTTP access is needed. Do not mix
`--compare` with `--baseline` or `--snapshot`. Prefix filenames beginning
with `--` with a directory such as `./`.

JSON includes `mode: "offline"`, `before` and `after` summaries (UTC time,
network, decimals and route count), `changes`, `highestSeverity` and `ok`.
The same severity rules apply as in live comparisons. Exit 0 means the saved
terms match, 1 indicates drift, and 2 indicates an input or output error.
Snapshots contain fingerprints, so changes identify fields without revealing
their original values. This check cannot establish snapshot authenticity,
current availability or compliance with today's policy.

## HTML output

Append `--html FILE` last in either live or offline mode.
Use a fresh filename for every run. The file is created exclusively with
owner-only permissions on POSIX. A completed audit writes HTML for exit
codes 0 and 1. Invalid arguments or a report write failure return 2.
A successfully saved snapshot remains on disk if HTML writing then fails.

The interactive [viewer](../Compare.html) accepts two local snapshots up to
1 MiB each. Its example uses synthetic snapshots. Check the date, network
and endpoint count below each file. Capture times include milliseconds.
A reminder appears when the capture time and all compared terms match,
regardless of JSON formatting, key order or endpoint order.
If the first file is newer, **Swap files** exchanges the inputs. You can
also keep their order. The viewer and exported HTML both flag reverse
comparisons, including reports from the CLI.

The report is script-free and has no external dependencies. Offline reports
show snapshot summaries and differences. Live reports include
endpoint names, comparable token prices and diagnostics. Expand
**Technical details** for raw units, field paths and chain diagnostics. Review before sharing.
The policy pass count excludes baseline and chain checks, so all routes
can match policy while the overall audit fails.
