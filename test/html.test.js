import test from 'node:test';
import assert from 'node:assert/strict';
import {render} from '../src/html.js';

test('chain errors and route issues are escaped without exposing arbitrary properties', () => {
  const html = render({ok:false,chain:{error:'RPC <script>'},network:'test',
    results:[{name:'a&b',issues:['accepts[0].amount'],url:'secret'}]});
  assert.match(html,/RPC &lt;script&gt;/);
  assert.match(html,/a&amp;b/);
  assert.match(html,/accepts\[0\].amount/);
  assert.doesNotMatch(html,/secret|<script>|Baseline comparison/);
});

test('policy success remains distinct from a failed baseline comparison', () => {
  const html = render({ok:false,chain:{chainId:'0x940',decimals:18},network:'test',
    results:[{name:'recent',issues:[]}],highestSeverity:'critical',
    changes:[{name:'old',status:'removed',severity:'high'},{field:'network',severity:'critical'}]});
  for (const text of ['Audit failed','1 / 1','removed','network','critical']) assert.ok(html.includes(text));
});

const live = {ok:false,network:'eip155:2368',chain:{chainId:'0x940',decimals:18},
  results:[{name:'recent',expectedAtomic:'10000000000000000',quotedAtomic:['20000000000000000'],
    issues:['accepts[0].amount']}]};
test('the main report shows the price discrepancy and keeps protocol vocabulary in details', () => {
  const [summary,technical] = render(live).split('<details>');
  assert.match(summary,/0\.01/);
  assert.match(summary,/0\.02/);
  assert.doesNotMatch(summary,/accepts\[|10000000000000000|eip155|Highest drift risk|Not compared/);
  assert.match(technical,/accepts\[0\].amount/);
  assert.match(technical,/10000000000000000/);
});

test('precision mismatch takes priority and suppresses unverified prices', () => {
  const [summary, details]=render({...live,chain:{error:'token decimals mismatch',decimals:6,expectedDecimals:18},
    changes:[],highestSeverity:null}).split('<details>');
  assert.match(summary,/Prices cannot be verified/);
  assert.match(details,/18.*6/);
  assert.doesNotMatch(summary,/0\.01|0\.02|No observed changes|None|Matched/);
});

test('exact display includes tiny amounts, multiple offers and large integers', () => {
  const summary = render({...live,results:[{...live.results[0],quotedAtomic:['1','9007199254740993000000000000000001']}]}).split('<details>')[0];
  assert.match(summary,/0\.000000000000000001/);
  assert.match(summary,/9007199254740993\.000000000000000001/);
});

test('only a single unambiguous difference claims a higher or lower price', () => {
  assert.match(render(live), /recent costs more than expected/);
  const row = live.results[0];
  const lower = {...row,quotedAtomic:['1']};
  assert.match(render({...live,results:[lower]}), /costs less than expected/);
  const mixed = {...row,quotedAtomic:['1','20000000000000000']};
  assert.doesNotMatch(render({...live,results:[mixed]}),/costs (more|less)/);
  const wrongToken = {...row,issues:['accepts[0].amount','accepts[0].asset']};
  assert.doesNotMatch(render({...live,results:[wrongToken]}).split('<details>')[0],/0\.02/);
});

test('offline example exports keep their label and put the highest risk first', () => {
  const snapshot = {createdAt:'2026-12-20T12:00:00.000Z',network:'eip155:2368',routeCount:2,decimals:18};
  const page = render({mode:'offline',ok:false,before:snapshot,after:snapshot,changes:[
    {name:'recent',status:'changed',fields:['maxTimeoutSeconds'],severity:'low'},
    {name:'nearby',status:'changed',fields:['payTo'],severity:'critical'}]},true);
  assert.ok(page.indexOf('Recipient changed') < page.indexOf('Payment time limit changed'));
  assert.match(page,/Example · Offline comparison/);
  assert.doesNotMatch(page,/<script|Expected atomic units/);
});

test('the main report states the expected and observed decimals without converting prices', () => {
  const [summary] = render({...live,chain:{error:'token decimals mismatch',decimals:6,expectedDecimals:18}}).split('<details>');
  assert.match(summary,/Expected 18 decimals, found 6/);
  assert.doesNotMatch(summary,/0\.01|0\.02/);
});

test('captures within one second remain distinct in the visible report', () => {
  const after = {createdAt:'2026-12-20T12:00:00.001Z',network:'eip155:2368',routeCount:2,decimals:18};
  const before = {...after,createdAt:'2026-12-20T12:00:00.999Z'};
  const page = render({mode:'offline',ok:true,before,after,changes:[]});
  assert.match(page,/first snapshot is newer/);
  assert.ok(page.includes('<time>2026-12-20 12:00:00.999 UTC</time>'));
  assert.ok(page.includes('<time>2026-12-20 12:00:00.001 UTC</time>'));
});

test('reverse comparisons keep their direction and recipient warning in exported reports', () => {
  const after = {createdAt:'2026-12-20T12:00:00.000Z',network:'eip155:2368',routeCount:2,decimals:18};
  const before = {...after,createdAt:'2026-12-21T12:00:00.000Z'};
  const page = render({mode:'offline',ok:false,before,after,changes:[
    {name:'risk',status:'removed',severity:'high'},
    {name:'nearby',status:'changed',fields:['payTo'],severity:'critical'}]});
  assert.match(page,/first snapshot is newer/);
  assert.match(page,/recipient before/i);
  assert.match(page,/Endpoint removed/);
  assert.doesNotMatch(page,/since the earlier|<script/);
});
