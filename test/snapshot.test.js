import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {diff, fingerprint, snapshot, validate} from '../src/snapshot.js';
import policy from '../policy.example.json' with {type:'json'};

const report = {ok:true, network:policy.network, chain:{decimals:18}, results:[{name:'recent'}]};
const offer = {network:policy.network, scheme:'exact', asset:policy.asset, payTo:policy.payTo,
  amount:'10000000000000000', maxTimeoutSeconds:60};
const url = policy.routes[0].url;
function observed(accepts=[offer], resource=url) {
  return new Map([['recent', fingerprint({accepts,resource:{url:resource}})]]);
}
const base = snapshot(report, observed());

test('baseline compares observed terms even if the new policy passes', () => {
  for (const [field,value] of Object.entries({amount:'2',payTo:policy.asset,asset:policy.payTo,
    network:'eip155:2366',scheme:'other',maxTimeoutSeconds:90})) {
    assert.deepEqual(diff(base,report,observed([{...offer,[field]:value}])),
      [{name:'recent',status:'changed',fields:[field],
      severity:field === 'maxTimeoutSeconds' ? 'low' : field === 'amount' ? 'high' : 'critical'}]);
  }
  assert.deepEqual(diff(base,report,observed([offer],url+'?a=1'))[0].fields,['resource.url']);
  assert.deepEqual(diff(base,report,observed([{...offer,asset:offer.asset.toLowerCase()}])),[]);
});

test('offer order is immaterial, counts and route membership are tracked', () => {
  const other = {...offer,maxTimeoutSeconds:90};
  const two = snapshot(report,observed([other,offer]));
  assert.deepEqual(diff(two,report,observed([offer,other])),[]);
  assert.equal(diff(two,report,observed())[0].status,'countChanged');
  assert.deepEqual(diff(base,{...report,results:[{name:'new'}]},new Map()),
    [{name:'new',status:'added',severity:'medium'},{name:'recent',status:'removed',severity:'high'}]);
  assert.equal(diff(base,report,new Map())[0].status,'unavailable');
  assert.deepEqual(diff(base,{...report,network:'eip155:2366',chain:{decimals:6}},observed()),
    [{field:'network',severity:'critical'},{field:'decimals',severity:'critical'}]);
});

test('rejects failed audits and malformed or ambiguous baselines', () => {
  assert.throws(() => snapshot({...report,ok:false},observed()));
  for (const patch of [{version:2},{routes:[]},{routes:[...base.routes,...base.routes]},
    {routes:[{...base.routes[0],hashes:{}}]}]) assert.throws(() => validate({...base,...patch}));
});

test('CLI creates private snapshots once, detects drift and preserves exit codes', t => {
  const dir = mkdtempSync(join(tmpdir(),'quote-test-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const file = join(dir,'base.json');
  function run(mode, patch={}, target=file, ...flags) {
    const mock = `globalThis.fetch = async (url, init) => {
      if (init.method === 'POST') return Response.json({jsonrpc:'2.0',id:1,
        result:JSON.parse(init.body).method === 'eth_chainId' ? '0x940' : '0x'+(18).toString(16).padStart(64,'0')});
      const q = {x402Version:2,resource:{url},accepts:[${JSON.stringify({...offer,...patch})}]};
      return new Response(null,{status:402,headers:{'payment-required':Buffer.from(JSON.stringify(q)).toString('base64')}});
    }`;
    return spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(mock),
      'src/cli.js','policy.example.json',mode,target,...flags],{encoding:'utf8'});
  }
  assert.equal(run('--snapshot',{amount:'1'}).status,1);
  assert.equal(existsSync(file),false);
  assert.equal(run('--snapshot').status,0);
  const original = readFileSync(file,'utf8');
  for (const secret of [url,offer.payTo,offer.asset,offer.amount]) assert.ok(!original.includes(secret));
  assert.equal(run('--snapshot',{maxTimeoutSeconds:90}).status,2);
  assert.equal(run('--baseline',{},'policy.example.json').status,2);
  const stable = run('--baseline');
  assert.equal(stable.status,0);
  assert.equal(JSON.parse(stable.stdout).highestSeverity,null);
  const html = join(dir,'report.html');
  const drift = run('--baseline',{maxTimeoutSeconds:90},file,'--html',html);
  const content = readFileSync(html,'utf8');
  assert.match(content,/Audit failed/);
  assert.match(content,/maxTimeoutSeconds/);
  assert.ok(!content.includes(url));
  assert.equal(run('--html',{},html).status,2);
  assert.equal(readFileSync(html,'utf8'),content);
  assert.equal(run('--html',{},join(dir,'pass.html')).status,0);
  assert.equal(drift.status,1);
  assert.equal(JSON.parse(drift.stdout).highestSeverity,'low');
  assert.deepEqual(JSON.parse(drift.stdout).changes.map(c=>c.fields),[['maxTimeoutSeconds'],['maxTimeoutSeconds']]);
  const later = join(dir,'later.json');
  assert.equal(run('--snapshot',{maxTimeoutSeconds:90},later).status,0);
  const offline = spawnSync(process.execPath,['src/cli.js','--compare',file,later],{encoding:'utf8'});
  assert.equal(offline.status,drift.status);
  const liveReport = JSON.parse(drift.stdout);
  const savedReport = JSON.parse(offline.stdout);
  for (const key of ['ok','highestSeverity','changes']) assert.deepEqual(savedReport[key], liveReport[key]);
  assert.equal(readFileSync(file,'utf8'),original);
});

test('mixed changes use the highest severity and count changes cannot mask a receiver change', () => {
  const altered = {...offer, payTo:policy.asset, amount:'7', maxTimeoutSeconds:5};
  const [mixed] = diff(base,report,observed([altered]));
  assert.equal(mixed.severity,'critical');
  const [extra] = diff(base,report,observed([offer,altered]));
  assert.equal(extra.severity,'critical');
  assert.deepEqual(extra.fields,['payTo','amount','maxTimeoutSeconds']);
  const [duplicate] = diff(base,report,observed([offer,offer]));
  assert.equal(duplicate.severity,'medium');
  assert.deepEqual(duplicate.fields,[]);
  assert.equal(diff(base,report,observed([offer],url+'?changed'))[0].severity,'high');
  assert.equal(diff(base,report,new Map())[0].severity,'high');
});

test('equal offer counts preserve changes to the frequency of timeout values', () => {
  const other = {...offer,maxTimeoutSeconds:90};
  const before = snapshot(report,observed([offer,offer,other]));
  assert.deepEqual(diff(before,report,observed([other,offer,other])),
    [{name:'recent',status:'changed',fields:['maxTimeoutSeconds'],severity:'low'}]);
});

test('rejects impossible snapshot dates rather than showing a different capture date', () => {
  assert.throws(()=>validate({...base,createdAt:'2026-02-30T00:00:00.000Z'}));
});
