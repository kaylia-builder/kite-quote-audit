// Exercise the distributed file directly, without starting a server.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {checkBuilder} from './policy.mjs';

const root = new URL('../',import.meta.url);
const path = file => fileURLToPath(new URL(file,root));
const browser = await chromium.launch();

async function check(width) {
  const page = await browser.newPage({viewport:{width,height:850}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  page.on('request',request => {
    if (!request.url().startsWith('file:')) errors.push(request.url());
  });
  await page.goto(new URL('Compare.html',root).href);
  const el = id => page.locator('#'+id);
  const click = id => el(id).click();
  const pick = (id, file) => el(id).setInputFiles(path(file));
  const fits = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const download = async () => {
    const pending = page.waitForEvent('download');
    await click('save');
    const html = await readFile(await (await pending).path(),'utf8');
    assert.doesNotMatch(html,/<script|before\.json|after\.json|[0-9a-f]{64}/i);
    return html;
  };

  await fits();
  await checkBuilder(page,width);
  await click('example');
  assert.match(await download(),/Example · Offline comparison/);
  await click('back');
  await click('compare');
  assert.equal(await el('before').getAttribute('aria-invalid'),'true');
  await pick('before','policy.example.json');
  await page.getByText(/This is a policy/).waitFor();
  await pick('after','examples/before.json');
  await el('after-info').waitFor();
  assert.match(await el('before-error').innerText(),/policy/);
  await el('before').setInputFiles({name:'large.json',mimeType:'application/json',buffer:Buffer.alloc(1024*1024+1)});
  await page.getByText(/1 MiB/).waitFor();
  await pick('before','examples/before.json');
  const duplicate = page.getByText(/same capture time and payment terms/);
  await duplicate.waitFor();
  const sample = JSON.parse(await readFile(path('examples/before.json'),'utf8'));
  const loadSnapshot = async (id,data) => {
    await el(id).setInputFiles({name:id+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await el(id+'-info').waitFor();
  };
  const {routes,...metadata} = sample;
  await loadSnapshot('after',{routes:[...routes].reverse(),...metadata});
  await duplicate.waitFor();
  await loadSnapshot('after',{...sample,decimals:6});
  assert.equal(await el('order').isVisible(),false);
  await loadSnapshot('after',{...sample,createdAt:'2026-12-25T01:02:03.001Z'});
  await loadSnapshot('before',{...sample,createdAt:'2026-12-25T01:02:03.999Z'});
  await el('swap').waitFor();
  assert.match(await el('before-info').innerText(),/03\.999 UTC/);
  assert.match(await el('after-info').innerText(),/03\.001 UTC/);
  await fits();
  await click('swap');
  await el('before-info').waitFor();
  await el('after-info').waitFor();
  assert.equal(await el('order').isVisible(),false);
  assert.equal(await el('before').getAttribute('aria-invalid'),null);
  await click('compare');
  await page.getByText('No observed changes').waitFor();
  await click('back');

  await pick('after','examples/before.json');
  await el('after-info').waitFor();
  await pick('before','examples/after.json');
  await el('swap').waitFor();
  await fits();
  await click('compare');
  await page.getByText('Endpoint removed').waitFor();
  assert.match(await download(),/first snapshot is newer/);
  await click('back');
  await click('swap');
  await click('compare');
  await page.getByText('New endpoint').waitFor();
  const saved = await download();
  assert.match(saved,/Price changed/);
  assert.doesNotMatch(saved,/Example ·|first snapshot is newer/);
  await page.locator('#output summary').press('Enter');
  assert.match(await el('output').innerText(),/maxTimeoutSeconds/);
  await fits();
  await click('back');

  // An older read that resolves late must not invalidate the replacement.
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = function () {
      if (this.name !== 'slow.json') return read.call(this);
      return new Promise(resolve => { window.finishRead = () => resolve('bad'); });
    };
  });
  await el('before').setInputFiles({name:'slow.json',mimeType:'application/json',buffer:Buffer.from('bad')});
  assert.equal(await el('compare').isDisabled(),true);
  for (const id of ['before','after']) {
    const data = JSON.parse(await readFile(path('examples/'+id+'.json'),'utf8'));
    data.routes = Array.from({length:50},(_,i) => ({...data.routes[0],name:'route-'+i}));
    await el(id).setInputFiles({name:id+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  }
  await page.evaluate(() => window.finishRead());
  await click('compare');
  await page.getByText('50 changes to review').waitFor();
  for (const id of ['back','save']) {
    const box = await el(id).boundingBox();
    assert.ok(box.y >= 0 && box.y+box.height <= 850, id+' is outside the first screen');
  }
  await fits();
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Offline viewer passed at '+width+'px');
}

try {
  for (const width of [375,1120,320,390,768,1024,1440]) await check(width);
} finally {
  await browser.close();
}
