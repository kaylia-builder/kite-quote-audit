import {render} from '../src/html.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {compile, compare} from '../src/audit.js';
import {audit} from '../src/network.js';
import policy from '../policy.example.json' with {type:'json'};

const [route, nearby] = compile(policy);
const offer = {maxTimeoutSeconds:60, network:policy.network, scheme:'exact', asset:policy.asset,
  payTo:policy.payTo, amount:'10000000000000000'};
const challenge = {x402Version:2, resource:{url:route.url}, accepts:[offer]};

function quoted(url) {
  const header = Buffer.from(JSON.stringify({...challenge, resource:{url}})).toString('base64');
  return new Response(null, {status:402,headers:{'payment-required':header}});
}

test('prices remain exact above safe integer range and down to one base unit', () => {
  assert.equal(route.amount, offer.amount);
  const one = {...route, price:'0.000000000000000001'};
  assert.equal(compile({...policy, routes:[one]})[0].amount, '1');
  for (const price of ['0','1e3',1,'-1','0.0000000000000000001','9'.repeat(78)])
    assert.throws(() => compile({...policy, routes:[{...one,price}]}));
});

test('reject unsafe policies before network access', async () => {
  let calls = 0;
  for (const patch of [{network:'eip155:1'}, {asset:'0x1'}, {payTo:'0x'+'0'.repeat(40)},
    {routes:[{...policy.routes[0],url:route.url+'#'}]},
    {routes:[{...policy.routes[0],url:[route.url]}]},
    {decimals:37}, {routes:[]}, {routes:[policy.routes[0],policy.routes[0]]},
    {routes:[{...policy.routes[0],url:'https://user:secret@example.com'}]}])
    await assert.rejects(audit({...policy,...patch}, 500, () => calls++));
  await assert.rejects(audit(policy, 0, () => calls++));
  assert.equal(calls, 0);
});

test('a matching first offer cannot mask a different second offer', () => {
  for (const key of Object.keys(offer)) {
    const accepts = [offer,{...offer,[key]:'wrong'}];
    assert.deepEqual(compare(policy, route, {...challenge, accepts}), ['accepts[1].'+key]);
  }
  assert.deepEqual(compare(policy,route,{...challenge,x402Version:1,accepts:[]}), ['x402Version','accepts']);
});

function fixture({id='0x940', decimals=18, first, log=[]} = {}) {
  let gets = 0;
  return async (url, init) => {
    log.push([url,init]);
    if (init.method === 'GET') {
      if (++gets === 1 && first) return first();
      return quoted(url);
    }
    const {method} = JSON.parse(init.body);
    const result = method === 'eth_chainId' ? id : '0x'+decimals.toString(16).padStart(64,'0');
    return Response.json({jsonrpc:'2.0',id:1,result});
  };
}

test('end-to-end fixture uses only read methods and refuses redirects', async () => {
  const log = [];
  const report = await audit(policy, 1000, fixture({log}));
  assert.equal(report.ok,true);
  assert.equal(log.length,4);
  assert.ok(log.every(([,init]) => init.redirect === 'error' && init.signal));
  assert.deepEqual(log.slice(0,2).map(([,init]) => JSON.parse(init.body).method), ['eth_chainId','eth_call']);
  assert.deepEqual(JSON.parse(log[1][1].body).params,[{to:policy.asset,data:'0x313ce567'},'latest']);
});

test('a chain or precision mismatch fails the report even if both HTTP checks pass', async () => {
  for (const config of [{id:'0x1'},{decimals:6}]) {
    const report = await audit(policy, 1000, fixture(config));
    assert.equal(report.ok,false);
    assert.match(report.chain.error,/mismatch/);
    assert.equal(report.results.length,2);
  }
});

test('isolates failed routes and omits response contents from errors', async () => {
  for (const first of [() => new Response('secret'), () => new Response(null,{status:402}),
    () => new Response(null,{status:402,headers:{'payment-required':'secret!'}}),
    () => { throw new DOMException('secret','TimeoutError'); }]) {
    const report = await audit(policy,1000,fixture({first}));
    assert.equal(report.ok,false);
    assert.ok(report.results[0].error);
    assert.deepEqual(report.results[1].issues,[]);
    assert.ok(!JSON.stringify(report).includes('secret'));
  }
});

test('missing CLI argument exits with a configuration error', () => {
  assert.equal(spawnSync(process.execPath,['src/cli.js']).status,2);
});

test('a same-price nearby quote cannot satisfy recent', async () => {
  const report = await audit(policy, 1000, fixture({first:() => quoted(nearby.url)}));
  assert.equal(report.ok, false);
  assert.deepEqual(report.results.map(row => row.issues), [['resource.url'], []]);
  assert.ok(!JSON.stringify(report).includes('latitude'));
});

test('resource must identify the full requested URL including the ordered query', () => {
  for (const url of [undefined, null, [nearby.url], '/nearby', 'invalid',
    nearby.url.replace('https:', 'http:'), nearby.url.replace('quakepay', 'other'),
    nearby.url.split('?')[0], nearby.url.replace('35', '36'),
    nearby.url.replace('latitude=35&longitude=139','longitude=139&latitude=35'),
    nearby.url + '#fragment', nearby.url.replace('https://','https://user@')]) {
    assert.deepEqual(compare(policy, nearby, {...challenge, resource:{url}}), ['resource.url']);
  }
  assert.deepEqual(compare(policy, route, {...challenge, resource:undefined, accepts:[]}),
    ['resource.url','accepts']);
});

test('each offer needs a positive safe integer timeout and object metadata if present', () => {
  for (const maxTimeoutSeconds of [undefined, null, false, '60', 0, -1, 1.5, 2**53]) {
    const accepts = [offer, {...offer, maxTimeoutSeconds}];
    assert.deepEqual(compare(policy, route, {...challenge, accepts}), ['accepts[1].maxTimeoutSeconds']);
  }
  for (const extra of [null, [], 'secret', 1]) {
    assert.deepEqual(compare(policy, route, {...challenge, accepts:[{...offer, extra}]}), ['accepts[0].extra']);
  }
  assert.deepEqual(compare(policy, route, {...challenge, accepts:[{...offer, extra:{name:'token'}}]}), []);
});

test('malformed containers produce one diagnostic per invalid object', () => {
  for (const value of [null, [], 'secret', 1, false]) {
    assert.deepEqual(compare(policy, route, value), ['challenge']);
    assert.deepEqual(compare(policy, route, {...challenge, accepts:[value, offer]}), ['accepts[0]']);
    assert.deepEqual(compare(policy, route, {...challenge, extensions:value}), ['extensions']);
  }
});

test('invalid wire representations fail locally without leaking payloads', async () => {
  const valid = Buffer.from(JSON.stringify(challenge)).toString('base64');
  const invalidUtf8 = Buffer.concat([Buffer.from('{"secret":"'), Buffer.from([255]), Buffer.from('"}')]);
  for (const raw of [valid+'=', valid+', '+valid, invalidUtf8.toString('base64'),
    Buffer.from('{"secret":').toString('base64'), 'A'.repeat(16388)]) {
    const first = () => new Response(null,{status:402,headers:{'payment-required':raw}});
    const report = await audit(policy,1000,fixture({first}));
    assert.equal(report.ok,false);
    assert.equal(report.results[0].error, raw.length > 16384
      ? 'missing or oversize payment-required' : 'invalid payment-required');
    assert.deepEqual(report.results[1].issues, []);
    assert.ok(!JSON.stringify(report).includes(raw));
  }
});

test('reports confirmed token precision drift even when the policy disagrees', async () => {
  const report = await audit(policy, 1000, fixture({decimals:6}));
  assert.equal(report.ok,false);
  assert.deepEqual(report.chain,{chainId:'0x940',error:'token decimals mismatch',expectedDecimals:18,decimals:6});
});

test('price evidence keeps distinct amounts exact and omits unrelated or malformed values', async () => {
  const first = () => new Response(null,{status:402,headers:{'payment-required':Buffer.from(
    JSON.stringify({...challenge,accepts:[offer,{...offer,amount:'20000000000000000'},
      {...offer,amount:'secret'},{...offer,amount:'3',asset:policy.payTo},
      {...offer,amount:'4',network:'eip155:2366'},{...offer,amount:'9'.repeat(80)}]})).toString('base64')}});
  const report = await audit(policy,1000,fixture({first}));
  assert.deepEqual(report.results[0].quotedAtomic,[offer.amount,'20000000000000000']);
  assert.doesNotMatch(JSON.stringify(report),/secret/);
  assert.equal(report.ok,false);
});

test('help is a successful command and mentions the offline viewer', () => {
  const help = spawnSync(process.execPath,['src/cli.js','--help'],{encoding:'utf8'});
  assert.equal(help.status,0);
  assert.match(help.stdout,/Compare.html/);
});

test('mixed quotes identify invalid amounts by option without claiming a price difference', async () => {
  for (const amount of ['secret', '01', 10, null, undefined, String(2n ** 256n)]) {
    const first = () => new Response(null,{status:402,headers:{'payment-required':Buffer.from(
      JSON.stringify({...challenge,accepts:[offer,{...offer,amount}]})).toString('base64')}});
    const report = await audit(policy,1000,fixture({first}));
    const row = report.results[0];
    assert.equal(report.ok,false);
    assert.deepEqual(row.issues,['accepts[1].amount']);
    assert.deepEqual(row.quotedAtomic,[offer.amount]);
    assert.deepEqual(row.amountIssues,[{index:1,reason:'invalid'}]);
    const page = render(report);
    const summary = page.split('<details>')[0];
    assert.match(summary,/Option 2 · Invalid amount/);
    assert.doesNotMatch(summary,/Price mismatch|Quoted price differs|costs (more|less)/);
    assert.match(summary,/data-label="Quoted">—/);
    assert.doesNotMatch(page + JSON.stringify(report), /secret/);
  }
});

test('different currency and comparable price differences remain distinct', async () => {
  const first = () => new Response(null,{status:402,headers:{'payment-required':Buffer.from(
    JSON.stringify({...challenge,accepts:[{...offer,amount:'2'}, {...offer,amount:'3',asset:policy.payTo}]})).toString('base64')}});
  const report = await audit(policy,1000,fixture({first}));
  assert.deepEqual(report.results[0].amountIssues,[
    {index:0,reason:'mismatch',quotedAtomic:'2'}, {index:1,reason:'currency'}
  ]);
  assert.deepEqual(report.results[0].quotedAtomic,['2']);
  assert.doesNotMatch(render(report),/costs (more|less)/);
});

test('HTTP diagnostics distinguish missing payment requests from service errors', async () => {
  for (const [status, text] of [[200,'Check payment settings'],[404,'Check endpoint'],
    [429,'Rate limited'],[503,'Service unavailable']]) {
    const first = () => new Response('private body',{status});
    const report = await audit(policy,1000,fixture({first}));
    assert.equal(report.ok,false);
    assert.equal(report.results[0].httpStatus,status);
    assert.equal(report.results[0].error,'expected 402, received '+status);
    const summary = render(report).split('<details>')[0];
    assert.ok(summary.includes('HTTP '+status+' · '+text));
    assert.doesNotMatch(summary,/private body/);
  }
});
