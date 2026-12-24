import test from 'node:test';
import assert from 'node:assert/strict';
import {chains, compile, PolicyError} from '../src/audit.js';
import {inspectPolicy} from '../src/policy.js';
import example from '../policy.example.json' with {type:'json'};

test('form previews and compiled routes agree across networks and token precisions', () => {
  for (const network of chains.keys()) {
    for (const [decimals,price,amount] of [
      [0,'9007199254740993','9007199254740993'],
      [6,'1.000001','1000001'],
      [18,'0.01','10000000000000000'],
      [36,'0.'+'0'.repeat(35)+'1','1'],
      [0,String(2n**256n-1n),String(2n**256n-1n)]
    ]) {
      const policy = {...example,network,decimals,routes:[{...example.routes[0],price}]};
      const preview = inspectPolicy(policy,chains);
      assert.deepEqual(preview.errors,[]);
      assert.equal(preview.routes[0].amount,amount);
      assert.deepEqual(compile(policy),preview.routes);
    }
  }
});

test('invalid fields have separate paths and do not echo private input', () => {
  const policy = {...example,asset:'private',payTo:'0x'+'0'.repeat(40),
    routes:[example.routes[0],{name:'recent',url:'https://private@example.org',price:'1e3'}]};
  const {routes,errors} = inspectPolicy(policy,chains);
  assert.deepEqual(errors.map(e => e.path),['asset','payTo','routes[1].name','routes[1].url','routes[1].price']);
  assert.doesNotMatch(JSON.stringify(errors),/private/);
  assert.equal(routes[0].amount,'10000000000000000');
  assert.equal(routes[1].amount,undefined);
  assert.throws(() => compile(policy),PolicyError);
});

test('both missing price and precision are reported on the first submission', () => {
  const policy = {...example,decimals:null,routes:[{...example.routes[0],price:''}]};
  assert.deepEqual(inspectPolicy(policy,chains).errors.map(e => e.path),['decimals','routes[0].price']);
});

test('invalid precision disables previews and excessive fractions never round', () => {
  for (const decimals of [null,37,-1,1.5,'18']) {
    const policy = {...example,decimals};
    const preview = inspectPolicy(policy,chains);
    assert.equal(preview.errors[0].path,'decimals');
    assert.ok(preview.routes.every(route => route.amount === undefined));
    assert.throws(() => compile(policy),PolicyError);
  }
  for (const price of ['0','1.0000001','1e2',String(2n**256n)]) {
    const policy = {...example,decimals:6,routes:[{...example.routes[0],price}]};
    assert.equal(inspectPolicy(policy,chains).errors[0].path,'routes[0].price');
    assert.throws(() => compile(policy),PolicyError);
  }
});

test('exactly 1 to 50 uniquely named routes can be exported', () => {
  const routes = Array.from({length:50},(_,i) => ({...example.routes[0],name:'route-'+i}));
  assert.equal(compile({...example,routes}).length,50);
  for (const entries of [[],[...routes,{...routes[0],name:'extra'}]]) {
    assert.equal(inspectPolicy({...example,routes:entries},chains).errors[0].path,'routes');
    assert.throws(() => compile({...example,routes:entries}),PolicyError);
  }
});
