# Architecture

The CLI reads a local trusted policy once. compile in src/audit.js validates
all routes before any requests and derives expected amounts using BigInt.
The network map pins testnet to rpc-testnet.gokite.ai and mainnet to
rpc.gokite.ai. src/network.js performs two sequential read-only RPC calls
then probes each route once. It limits RPC bodies to 8192 bytes and encoded
challenges to 16384 characters. It discards GET bodies. compare returns
field paths without logging raw headers or URLs. An unavailable RPC still
allows route diagnostics, with an overall failed status.

Develop locally by changing the pure comparison rules first, adding a
fixture in test/audit.test.js, then running npm test and npm run build.
The injected fetch function separates offline fixtures from the real CLI.
