import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {compile, compare} from '../src/audit.js';
import {audit} from '../src/network.js';
import policy from '../policy.example.json' with {type:'json'};

const [route] = compile(policy);
const offer = {network:policy.network, scheme:'exact', asset:policy.asset,
  payTo:policy.payTo, amount:'10000000000000000'};
const challenge = {x402Version:2, accepts:[offer]};
const header = Buffer.from(JSON.stringify(challenge)).toString('base64');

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
  assert.deepEqual(compare(policy,route,{x402Version:1,accepts:[]}), ['x402Version','accepts']);
});

function fixture({id='0x940', decimals=18, first, log=[]} = {}) {
  let gets = 0;
  return async (url, init) => {
    log.push([url,init]);
    if (init.method === 'GET') {
      if (++gets === 1 && first) return first();
      return new Response(null, {status:402,headers:{'payment-required':header}});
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
