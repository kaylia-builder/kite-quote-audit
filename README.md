# Kite Quote Audit

See whether your paid API is asking for the right price, token and recipient
before anyone pays. No wallet or account needed.

## Compare saved quotes

1. Save [Compare.html](Compare.html) to your computer. On GitHub, choose **Download raw file**.
2. Open the file in a browser and select **Try an example**. No installation required.
3. Choose **Use my files** and select two [snapshots](docs/CLI.md#snapshots).
   Check their dates and networks. If the newer file comes first, select
   **Swap files** to see changes in chronological order.
4. Select **Compare quotes**. Use **Change files** to replace either snapshot.

The comparison runs on your device. It shows **what changed**, with the
highest risks first. **Save report** creates a standalone file you can open
later. Check the endpoint names before sharing it.

![Example showing a changed price, a new endpoint and a changed time limit](docs/offline-comparison.png)

## Create or edit a policy

1. Open [Compare.html](Compare.html) and choose **Create policy**.
   Start blank, select **Import policy** to edit a saved JSON file, or
   choose **Load testnet example** to try the demo.
2. Verify the network, token contract, decimals and recipient independently.
   Enter each trusted GET endpoint and its expected price in tokens.
   Keep secrets out of URLs.
3. Expand **Review policy.json** to check the full addresses and URLs.
   Download the file into the repository root.
4. With Node.js 22.12+, run the copied command there to save a snapshot.
   Repeat with a new filename for the next check.

Editing stays offline. The CLI contacts the network and saves a snapshot
only when all checks pass. See the [developer guide](docs/CLI.md#policy-and-responses)
for field rules.

## Check a current price

A live report shows the expected price alongside what the API actually
asked for. In this example, one endpoint quoted twice the expected amount.

![Sample live check showing 0.01 expected and 0.02 quoted for recent](docs/price-check.png)

If a price or recipient looks wrong, confirm the settings with the service
owner before accepting payments. A saved comparison cannot recover old
prices or check today's service. Neither check makes a payment.

## For developers

Run a read-only Kite x402 check from the repository with Node.js 22.12+.
The example contacts Kite testnet and two public QuakePay endpoints.

~~~sh
node src/cli.js policy.example.json --html quotes.audit.html
~~~

Open the report or use the JSON output in CI. The [developer guide](docs/CLI.md)
covers setup, snapshot creation, comparison and exit codes.

[Architecture](docs/ARCHITECTURE.md) · [Testing](docs/TESTING.md) ·
[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)
