# Kite Quote Audit

A read-only release check for teams shipping Kite x402 APIs. Catch a changed
receiver, wrong token, or accidental price change across several GET routes
before pointing agents at a release. No account, private key or wallet required.

## Try it offline

Use Node.js 22.12+ with npm. Clone the repository and enter its directory.
There are no third-party dependencies or install step.

~~~sh
node src/cli.js --compare examples/before.json examples/after.json --html demo.audit.html
~~~

Open `demo.audit.html` locally. These synthetic snapshots show a price
change on `recent`, a timeout change on `nearby` and a new `risk` route.
**Exit 1 is expected** because the comparison detects drift. Compare
`examples/before.json` with itself for exit 0. Use a new HTML filename
on each run or omit `--html` for JSON alone.

![Offline report with three changes and a highest severity of high](docs/offline-comparison.png)

## Run a live audit

~~~sh
cp .env.example .env
cp policy.example.json policy.json
npm run audit:quotes -- policy.json
~~~

This makes real HTTPS requests. The sample queries Kite testnet and two public
QuakePay routes. QuakePay is an external demonstration target. No server
checkout is required. For machine-readable stdout use
`node src/cli.js policy.json` (export environment variables in the shell).

## Open a standalone HTML report

~~~sh
node src/cli.js policy.example.json --html quotes.audit.html
~~~

Open the new file locally. It shows chain verification and route policy
results. Add `--baseline before.snapshot.json` before `--html` to include
drift severity and changed fields. JSON still goes to stdout.

The manual [Live quote report](.github/workflows/report.yml) workflow runs
the public testnet example and keeps the HTML artifact for seven days,
including on audit failure. Run it on a trusted revision only. Push and
pull request checks remain offline.

## Compare releases

Save a passing audit before a deployment and check the same routes afterward.

~~~sh
node src/cli.js policy.example.json --snapshot before.snapshot.json
node src/cli.js policy.example.json --baseline before.snapshot.json
~~~

The second command checks both the current policy and the saved observations.
A timeout change from 60 to 90 seconds passes the positive-integer check
but appears in `changes` and returns exit 1. Use a fresh filename for each
approved baseline. Each change carries a severity from low to critical.
Review highestSeverity first, then check the affected routes. Any drift
fails the check regardless of severity. See [snapshot details](docs/CLI.md#snapshots).

If you archived passing snapshots from both releases, review them without
contacting either deployment. The first file is the baseline. An offline
match only describes the saved observations. Run a live audit for current
chain and route checks.

~~~sh
node src/cli.js --compare before.snapshot.json after.snapshot.json
~~~

## What is verified

- src/network.js queries eth_chainId and the ERC-20 decimals() function
  (eth_call selector 0x313ce567) on the selected Kite RPC. A mismatch fails
  the report even when all offers match.
- src/audit.js converts decimal strings to integer units without floating point.
  Every offer in every HTTP 402 PAYMENT-REQUIRED header must advertise x402 v2
  exact with the configured Kite network, token, receiver and route amount.
- Each offer needs a positive safe integer maxTimeoutSeconds. Optional
  offer extra and top-level extensions must be JSON objects when present.
- Each quote must identify the requested route in resource.url, including
  the exact query string. A quote for another route fails even at the same price.
- src/cli.js emits a JSON report and process exit status for CI. Route failures
  are isolated. A matching first offer cannot hide a conflicting second offer.

The example uses eip155:2368, 18-decimal testnet PYUSD and 0.01 tokens.
On 2026-12-18 a live run returned chain 0x940, decimals 18 and no issues for
recent and nearby. To reproduce a failure, change only the first price to
"0.02". With unchanged quotes expect accepts[0].amount and exit 1.

## Scope

One strict asset/receiver policy per file. Intentional multi-token offers need
a different policy model. Only trusted operator-supplied URLs should be used.
No redirects, authenticated routes, payment signing, settlement, exchange-rate
checks or verification of paid content. A correct quote
does not prove that a service will deliver. Mainnet is configurable but has
not been live-tested. Offline tests use synthetic responses.

[CLI and policy](docs/CLI.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Testing and deployment](docs/TESTING.md) · [Contributing](CONTRIBUTING.md) ·
[Changes](CHANGELOG.md) · [MIT](LICENSE)
