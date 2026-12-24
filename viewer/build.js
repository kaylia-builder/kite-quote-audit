import {readFileSync, writeFileSync} from 'node:fs';
import {styles, brand} from '../src/html.js';
import {inspectPolicy} from '../src/policy.js';
import {chains, validate} from '../src/comparison.js';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const samples = ['before','after'].map(key => validate(JSON.parse(read('../examples/'+key+'.json'))));
const samplePolicy = JSON.parse(read('../policy.example.json'));
if (samplePolicy.network !== 'eip155:2368' || inspectPolicy(samplePolicy,chains).errors.length)
  throw Error('The builder needs a valid testnet example.');
const inline = data => JSON.stringify(data).replaceAll('<','\\u003c');
const application = [read('../src/comparison.js'), read('../src/html.js'), read('../src/policy.js'),
  'const samples = '+inline(samples)+';', 'const samplePolicy = '+inline(samplePolicy)+';',
  read('app.js'), read('builder.js')].join('\n');
if (/<\/script/i.test(application)) throw Error('Inline script terminator in viewer source');
const html = read('page.html').replace('/* shared */', () => styles)
  .replace('/* builder */', () => read('builder.css').trimEnd())
  .replace('<!-- builder -->', () => read('builder.html').trimEnd())
  .replace('<!-- brand -->', () => brand).replace('/* application */', () => application);
if (process.argv.includes('--check')) {
  if (html !== read('../Compare.html')) throw Error('Compare.html is stale. Run npm run viewer.');
} else {
  writeFileSync(new URL('../Compare.html',import.meta.url),html);
}
