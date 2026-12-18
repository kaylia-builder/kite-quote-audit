# CLI reference

Run `node src/cli.js policy.example.json` from the root. The npm wrapper
also reads an optional .env file. KITE_TIMEOUT_MS is a per-request integer
from 100 to 60000, default 12000. Each route gets a separate timeout.

Use policy.example.json as a complete input. Set network to eip155:2368
(testnet) or eip155:2366 (mainnet). Set asset and payTo to nonzero 20-byte
hex addresses, decimals to an integer from 0 to 36. Provide 1–50 routes.
Names must be unique and contain 1–48 ASCII letters, digits, underscores
or hyphens. Use HTTPS URLs without embedded credentials or fragments.
Prices are positive token strings such as "0.01", within uint256 after
conversion. Exponents, rounding and excess fractional digits are rejected.
Use independently verified addresses. Never include secrets in URLs.

Example of a single-route failure with a changed receiver in the second offer:

~~~json
{"ok":false,"network":"eip155:2368","chain":{"chainId":"0x940","decimals":18},
 "results":[{"name":"recent","expectedAtomic":"10000000000000000","issues":["accepts[1].payTo"]}]}
~~~

Exit 0 means all checks passed. Exit 1 means drift or unavailable evidence.
Inspect chain.error and each route's error or issues. Indexes start at zero.
Exit 2 indicates invalid invocation, unreadable file or invalid configuration.
Only an HTTP 402 with a canonical standard base64 UTF-8 JSON header is supported.
