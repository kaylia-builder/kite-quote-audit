import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compile} from '../src/audit.js';
import example from '../policy.example.json' with {type:'json'};

export async function checkBuilder(page, width) {
  const el = id => page.locator('#'+id);
  const click = id => el(id).click();
  const rows = page.locator('#routes fieldset');
  const submit = page.getByRole('button',{name:'Download policy.json'});
  const fits = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const download = async () => {
    const pending = page.waitForEvent('download');
    await submit.click();
    const file = await pending;
    assert.equal(file.suggestedFilename(),'policy.json');
    const json = await readFile(await file.path(),'utf8');
    assert.equal(await el('preview').textContent(),json);
    return JSON.parse(json);
  };
  await click('open-builder');
  await fits();
  await submit.click();
  assert.equal(await page.locator('#policy [aria-invalid]').count(),6);
  await click('fill-example');
  assert.equal(await rows.count(),2);
  assert.equal(await rows.first().locator('output').textContent(),'10000000000000000');
  const review = page.locator('#policy summary');
  await review.press('Enter');
  assert.equal(await el('preview').isVisible(),true);
  await fits();
  assert.deepEqual(await download(),example);
  await el('payTo').fill('0x'+'0'.repeat(40));
  assert.doesNotMatch(await el('preview').textContent(),/payTo/);
  await submit.click();
  assert.equal(await el('payTo').evaluate(node => node === document.activeElement),true);
  assert.equal(await el('payTo').getAttribute('aria-invalid'),'true');
  await el('payTo').fill(example.payTo);
  await review.press('Enter');
  await el('network').selectOption('eip155:2366');
  await click('add-route');
  const extra = rows.last();
  await extra.getByLabel('Name').fill('recent');
  await extra.getByLabel('HTTPS URL').fill('http://example.org/new');
  await extra.getByLabel('Price in tokens').fill('0.0000001');
  await el('decimals').fill('6');
  await submit.click();
  assert.equal(await extra.locator('[aria-invalid]').count(),3);
  assert.equal(await extra.locator('output').textContent(),'—');
  await fits();
  await extra.getByLabel('Name').fill('other');
  await extra.getByLabel('HTTPS URL').fill('https://example.org/new?a=1&b=2');
  await extra.getByLabel('Price in tokens').fill('0.000001');
  assert.equal(await extra.locator('output').textContent(),'1');
  await rows.first().getByRole('button').click();
  await click('close-builder');
  await click('open-builder');
  assert.equal(await rows.count(),2);
  assert.equal(await extra.getByLabel('Name').inputValue(),'other');
  page.once('dialog',dialog => dialog.dismiss());
  await click('fill-example');
  const result = await download();
  assert.equal(result.network,'eip155:2366');
  assert.deepEqual(result.routes.map(route=>route.name),['nearby','other']);
  assert.deepEqual(compile(result).map(route=>route.amount),['10000','1']);
  assert.equal(result.routes[1].url,'https://example.org/new?a=1&b=2');
  await el('decimals').fill('');
  assert.equal(await extra.locator('output').textContent(),'—');
  await el('decimals').fill('0');
  await extra.getByLabel('Price in tokens').fill('9007199254740993');
  assert.equal(await extra.locator('output').textContent(),'9007199254740993');
  await fits();
  if (width === 375) {
    await page.evaluate(() => {
      Object.defineProperty(navigator,'clipboard',{value:undefined});
    });
    await click('copy-command');
    assert.match(await el('copy-result').innerText(),/manually/);
    assert.equal(await page.evaluate(() => getSelection().toString()),'node src/cli.js policy.json --snapshot before.snapshot.json');
    await page.evaluate(() => {
      const add = document.querySelector('#add-route');
      for (let i=0;i<50;i++) add.click();
    });
    assert.equal(await rows.count(),50);
    assert.equal(await el('add-route').isDisabled(),true);
    await extra.getByRole('button').click();
    assert.equal(await el('add-route').isEnabled(),true);
  }
  await click('close-builder');
  await page.getByRole('heading',{name:'Compare saved quotes'}).waitFor();
}
