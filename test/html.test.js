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
