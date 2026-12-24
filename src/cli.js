import {readFile, writeFile} from 'node:fs/promises';
import {PolicyError} from './audit.js';
import {render} from './html.js';
import {audit} from './network.js';
import {compareSnapshots, diff, fingerprint, highestSeverity, snapshot, validate} from './snapshot.js';

const usage = `Usage: node src/cli.js policy.json [--snapshot FILE | --baseline FILE] [--html FILE]
       node src/cli.js --compare BEFORE AFTER [--html FILE]`;
const help = `Check the prices, tokens and recipients your API quotes before taking payments.

Open Compare.html to create a policy or compare saved snapshots offline.

${usage}

Live check     node src/cli.js policy.example.json --html quotes.audit.html
Offline demo   node src/cli.js --compare examples/before.json examples/after.json
Exit codes     0 passed, 1 review required, 2 input or output error`;
const isFile = value => value && !value.startsWith('--');
class InputError extends Error {}

function parse(args) {
  const html = args.at(-2) === '--html' ? args.splice(-2)[1] : undefined;
  if (html !== undefined && !isFile(html)) throw new InputError(usage);
  if (args[0] === '--compare') {
    if (args.length !== 3 || !args.slice(1).every(isFile)) throw new InputError(usage);
    return {before:args[1], after:args[2], html};
  }
  const [policyPath, mode, path] = args;
  if (!isFile(policyPath) || (args.length !== 1 &&
      !(args.length === 3 && ['--snapshot','--baseline'].includes(mode) && isFile(path)))) throw new InputError(usage);
  return {policyPath, mode, path, html};
}

async function readInput(path, label) {
  let content;
  try { content = await readFile(path, 'utf8'); }
  catch { throw new InputError('Cannot open the ' + label + ' file. Check the path and permissions.'); }
  try {
    const data = JSON.parse(content);
    return label === 'policy' ? data : validate(data);
  } catch {
    throw new InputError('Invalid ' + label + ' file. ' + (label === 'policy'
      ? 'Check the JSON syntax.' : 'Choose a version 1 snapshot saved by Kite Quote Audit.'));
  }
}

async function save(path, content, label) {
  try { await writeFile(path, content, {flag:'wx', mode:0o600}); }
  catch { throw new InputError('Cannot create ' + label + '. Use a new writable file path.'); }
}

async function live({policyPath, mode, path}) {
  const previous = mode === '--baseline' ? await readInput(path,'baseline') : null;
  const policy = await readInput(policyPath,'policy');
  const timeout = Number(process.env.KITE_TIMEOUT_MS ?? 12000);
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 60000)
    throw new InputError('KITE_TIMEOUT_MS must be an integer from 100 to 60000.');
  const observations = new Map();
  const observe = (name, quote) => observations.set(name, fingerprint(quote));
  const report = await audit(policy, timeout, fetch, mode ? observe : undefined);
  if (previous) {
    report.changes = diff(previous, report, observations);
    report.highestSeverity = highestSeverity(report.changes);
    report.ok &&= report.changes.length === 0;
  } else if (mode === '--snapshot' && report.ok) {
    await save(path, JSON.stringify(snapshot(report, observations), null, 2)+'\n','snapshot');
  }
  return report;
}

async function main(args) {
  if (args.length === 1 && ['--help','-h'].includes(args[0])) return console.log(help);
  const options = parse(args);
  const report = options.before
    ? compareSnapshots(await readInput(options.before,'before snapshot'), await readInput(options.after,'after snapshot'))
    : await live(options);
  if (options.html) await save(options.html, render(report), 'HTML report');
  process.exitCode = report.ok ? 0 : 1;
  process.stdout.write(JSON.stringify(report, null, 2)+'\n');
}

process.stdout.on('error', () => {
  console.error('Cannot write the result. Check the output destination.');
  process.exitCode = 2;
});
try { await main(process.argv.slice(2)); }
catch (error) {
  console.error(error instanceof InputError || error instanceof PolicyError ? error.message : 'Could not complete the audit.');
  process.exitCode = 2;
}
