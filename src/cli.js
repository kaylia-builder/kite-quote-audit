import {readFile, writeFile} from 'node:fs/promises';
import {audit} from './network.js';
import {diff, fingerprint, highestSeverity, snapshot, validate} from './snapshot.js';

const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const [policyPath, mode, path] = process.argv.slice(2);
let error = 'Usage: node src/cli.js policy.json [--snapshot FILE | --baseline FILE]';
try {
  if (process.argv.length !== 3 && !(process.argv.length === 5 && path &&
      ['--snapshot','--baseline'].includes(mode))) throw Error();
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
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.ok ? 0 : 1;
} catch {
  console.error(error);
  process.exitCode = 2;
}
