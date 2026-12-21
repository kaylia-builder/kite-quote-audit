import {readFileSync, writeFileSync} from 'node:fs';
import {styles, brand} from '../src/html.js';
import {validate} from '../src/comparison.js';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const samples = ['before','after'].map(key => validate(JSON.parse(read('../examples/'+key+'.json'))));
const application = [read('../src/comparison.js'), read('../src/html.js'),
  'const samples = '+JSON.stringify(samples).replaceAll('<','\\u003c')+';', read('app.js')].join('\n');
if (/<\/script/i.test(application)) throw Error('Inline script terminator in viewer source');
const html = read('page.html').replace('/* shared */', () => styles)
  .replace('<!-- brand -->', () => brand).replace('/* application */', () => application);
if (process.argv.includes('--check')) {
  if (html !== read('../Compare.html')) throw Error('Compare.html is stale. Run npm run viewer.');
} else {
  writeFileSync(new URL('../Compare.html',import.meta.url),html);
}
