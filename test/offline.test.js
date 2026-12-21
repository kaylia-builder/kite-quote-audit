import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import before from '../examples/before.json' with {type:'json'};
import after from '../examples/after.json' with {type:'json'};

const first = 'examples/before.json';
const second = 'examples/after.json';

function run(...args) {
  const guard = 'globalThis.fetch = () => process.exit(99)';
  return spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(guard),
    'src/cli.js', '--compare', ...args], {
    encoding:'utf8', env:{...process.env, KITE_TIMEOUT_MS:'invalid'}
  });
}

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-offline-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  return dir;
}

test('offline example compares saved terms in argument order without fetching', () => {
  const comparison = run(first, second);
  assert.equal(comparison.status, 1, comparison.stderr);
  const report = JSON.parse(comparison.stdout);
  assert.equal(report.mode, 'offline');
  assert.equal(report.ok, false);
  assert.deepEqual(report.before, {createdAt:before.createdAt, network:before.network, decimals:18, routeCount:2});
  assert.equal(report.after.routeCount, 3);
  assert.equal(report.highestSeverity, 'high');
  assert.deepEqual(report.changes, [
    {name:'recent',status:'changed',fields:['amount'],severity:'high'},
    {name:'nearby',status:'changed',fields:['maxTimeoutSeconds'],severity:'low'},
    {name:'risk',status:'added',severity:'medium'}
  ]);
  assert.deepEqual(JSON.parse(run(second, first).stdout).changes.at(-1),
    {name:'risk',status:'removed',severity:'high'});
});

test('timestamps and route order alone do not cause drift or expose extra data', t => {
  const dir = folder(t);
  const saved = join(dir, 'private.json');
  const html = join(dir, 'report.html');
  writeFileSync(saved, JSON.stringify({...before, routes:[...before.routes].reverse(),
    createdAt:after.createdAt, note:'private-note'}));
  const result = run(first, saved, '--html', html);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.highestSeverity, null);
  assert.deepEqual(report.changes, []);
  const page = readFileSync(html, 'utf8');
  assert.match(page, /No observed changes/);
  assert.doesNotMatch(page, /Verified|Policy checks|Audit passed|<script/i);
  for (const output of [page, result.stdout]) {
    assert.doesNotMatch(output, /private-note|[a-f0-9]{64}|private\.json/);
    assert.ok(output.includes(after.createdAt));
  }
});

test('offline HTML labels saved evidence, preserves input and refuses overwrite', t => {
  const dir = folder(t);
  const html = join(dir, 'report.html');
  const saved = join(dir, 'after.json');
  const next = structuredClone(after);
  next.network = 'eip155:2366';
  next.decimals = 6;
  next.routes[0].count = 2;
  writeFileSync(saved, JSON.stringify(next));
  const result = run(first, saved, '--html', html);
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.highestSeverity, 'critical');
  assert.deepEqual(report.changes.slice(0, 2), [
    {field:'network', severity:'critical'}, {field:'decimals', severity:'critical'}
  ]);
  assert.deepEqual(report.changes[2], {name:'recent',status:'countChanged',before:1,after:2,
    fields:['amount'],severity:'high'});
  const page = readFileSync(html, 'utf8');
  assert.match(page, /Offline comparison/i);
  assert.match(page, /1 → 2/);
  assert.doesNotMatch(page, /Chain verification|Route policy checks/);
  if (process.platform !== 'win32') assert.equal(statSync(html).mode & 0o077, 0);
  assert.equal(run(first, second, '--html', html).status, 2);
  assert.equal(readFileSync(html, 'utf8'), page);
  assert.equal(run(first, saved, '--html', saved).status, 2);
  assert.deepEqual(JSON.parse(readFileSync(saved, 'utf8')), next);
});

test('invalid offline input fails before writing a report and redacts errors', t => {
  const dir = folder(t);
  const bad = join(dir, 'sensitive.json');
  const html = join(dir, 'report.html');
  for (const payload of ['sensitive', JSON.stringify({...before, version:2}),
    JSON.stringify({...before, routes:[before.routes[0], before.routes[0]]})]) {
    writeFileSync(bad, payload);
    for (const pair of [[first, bad], [bad, second]]) {
      const result = run(...pair, '--html', html);
      assert.equal(result.status, 2);
      assert.equal(result.stdout, '');
      assert.doesNotMatch(result.stderr, /sensitive/);
      assert.equal(existsSync(html), false);
    }
  }
  for (const args of [[], [first], [first, '--html', html], [first, second, '--baseline', first],
    [first, second, '--snapshot', html], [first, second, '--html']]) {
    const result = run(...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Usage:.*--compare/s);
  }
  assert.equal(existsSync(html), false);
});

test('the CLI identifies the failing policy field without displaying input values', t => {
  const file = join(folder(t),'private.json');
  const invoke = () => spawnSync(process.execPath,['src/cli.js',file], {encoding:'utf8',env:{...process.env,KITE_TIMEOUT_MS:'500'}});
  assert.match(invoke().stderr,/Cannot open the policy/);
  writeFileSync(file,'{"secret":');
  assert.match(invoke().stderr,/JSON syntax/);
  const policy = JSON.parse(readFileSync('policy.example.json','utf8'));
  policy.routes[1].price = 'secret';
  writeFileSync(file,JSON.stringify(policy));
  const bad = invoke();
  assert.equal(bad.status,2);
  assert.match(bad.stderr,/routes\[1\].price/);
  assert.doesNotMatch(bad.stderr,/secret|private/);
});
