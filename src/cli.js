import {readFile, writeFile} from 'node:fs/promises';
import {render} from './html.js';
import {audit} from './network.js';
import {compareSnapshots, diff, fingerprint, highestSeverity, snapshot, validate} from './snapshot.js';

const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const usage = `Usage: node src/cli.js policy.json [--snapshot FILE | --baseline FILE] [--html FILE]
       node src/cli.js --compare BEFORE AFTER [--html FILE]`;
const isFile = value => value && !value.startsWith('--');

function parse(args) {
  const html = args.at(-2) === '--html' ? args.splice(-2)[1] : undefined;
  if (html !== undefined && !isFile(html)) throw Error();
  if (args[0] === '--compare') {
    if (args.length !== 3 || !args.slice(1).every(isFile)) throw Error();
    return {before:args[1], after:args[2], html};
  }
  const [policyPath, mode, path] = args;
  if (!isFile(policyPath) || (args.length !== 1 &&
      !(args.length === 3 && ['--snapshot','--baseline'].includes(mode) && isFile(path)))) throw Error();
  return {policyPath, mode, path, html};
}

let error = usage;
async function live({policyPath, mode, path}) {
  error = 'Cannot read or validate baseline.';
  const previous = mode === '--baseline' ? validate(await readJson(path)) : null;
  error = 'Check policy file, route fields and KITE_TIMEOUT_MS.';
  const policy = await readJson(policyPath);
  const observations = new Map();
  const observe = (name, quote) => observations.set(name, fingerprint(quote));
  const report = await audit(policy, Number(process.env.KITE_TIMEOUT_MS ?? 12000),
    fetch, mode ? observe : undefined);
  if (previous) {
    report.changes = diff(previous, report, observations);
    report.highestSeverity = highestSeverity(report.changes);
    report.ok &&= report.changes.length === 0;
  } else if (mode === '--snapshot' && report.ok) {
    error = 'Cannot create snapshot. Use a new writable file path.';
    await writeFile(path, JSON.stringify(snapshot(report, observations), null, 2)+'\n',
      {flag:'wx', mode:0o600});
  }
  return report;
}

try {
  const options = parse(process.argv.slice(2));
  error = 'Cannot read or validate snapshots.';
  const report = options.before
    ? compareSnapshots(await readJson(options.before), await readJson(options.after))
    : await live(options);
  if (options.html) {
    error = 'Cannot create HTML report. Use a new writable file path.';
    await writeFile(options.html, render(report), {flag:'wx', mode:0o600});
  }
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.ok ? 0 : 1;
} catch {
  console.error(error);
  process.exitCode = 2;
}
