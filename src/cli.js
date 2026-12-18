import {readFile} from 'node:fs/promises';
import {audit} from './network.js';

try {
  if (process.argv.length !== 3) throw Error();
  const policy = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const report = await audit(policy, Number(process.env.KITE_TIMEOUT_MS ?? 12000));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.ok ? 0 : 1;
} catch {
  console.error('Check policy file, route fields and KITE_TIMEOUT_MS. Usage: node src/cli.js policy.example.json');
  process.exitCode = 2;
}
