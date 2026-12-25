// Compiled into one offline page with the shared comparison and reporting code.
const byId = id => document.getElementById(id);
const slots = ['before','after'].map(id => ({
  input:byId(id), info:byId(id+'-info'), error:byId(id+'-error'),
  data:null, reading:false, revision:0
}));
const [before, after] = slots;
const output = byId('output');
const actions = byId('report-actions');
const back = byId('back');
const save = byId('save');

function refresh() {
  byId('compare').disabled = slots.some(slot => slot.reading);
  const both = before.data && after.data;
  const reversed = both && Date.parse(before.data.createdAt) > Date.parse(after.data.createdAt);
  const identical = both && before.data.createdAt === after.data.createdAt &&
    compareTerms(before.data,after.data).length === 0;
  byId('order').hidden = !reversed && !identical;
  byId('swap').hidden = !reversed;
  byId('notice').textContent = reversed ? 'The first snapshot is newer.' :
    identical ? 'Both snapshots have the same capture time and payment terms.' : '';
}

function problem(slot, message) {
  slot.input.setAttribute('aria-invalid','true');
  slot.error.textContent = message;
}

async function inspect(slot) {
  // A slower read must never replace a newer selection or clear its error.
  const revision = ++slot.revision;
  const file = slot.input.files[0];
  slot.data = null;
  slot.error.textContent = slot.info.textContent = '';
  slot.input.removeAttribute('aria-invalid');
  slot.reading = true;
  refresh();
  try {
    if (!file) return;
    if (file.size > 1024*1024) return problem(slot,'Choose a file no larger than 1 MiB.');
    const text = await file.text();
    if (revision !== slot.revision) return;
    const data = JSON.parse(text);
    if (data?.version === undefined && data?.asset && data?.payTo && data?.routes)
      return problem(slot,'This is a policy. Choose a snapshot instead.');
    slot.data = validate(data);
    const count = data.routes.length;
    slot.info.textContent = timestamp(data.createdAt) + '\n' + networkName(data.network) +
      ' · ' + count + (count === 1 ? ' endpoint' : ' endpoints');
  } catch {
    if (revision === slot.revision) problem(slot,'Choose a valid Kite Quote Audit snapshot (.json).');
  } finally {
    if (revision === slot.revision) {
      slot.reading = false;
      refresh();
    }
  }
}

for (const slot of slots) slot.input.onchange = () => inspect(slot);
byId('swap').onclick = () => {
  const earlier = after.input.files;
  after.input.files = before.input.files;
  before.input.files = earlier;
  for (const slot of slots) inspect(slot);
  before.input.focus();
};

function downloadFile(name,type,content) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content],{type}));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function display(first, second, example) {
  const report = compareSnapshots(first, second);
  output.innerHTML = reportBody(report, example);
  output.querySelector('header').after(actions);
  back.textContent = example ? 'Use my files' : 'Change files';
  save.onclick = () => downloadFile(example ? 'example.audit.html' : 'comparison.audit.html',
    'text/html',render(report,example));
  byId('start').hidden = true;
  byId('result').hidden = false;
  output.focus();
  window.scrollTo(0,0);
}

byId('compare').onclick = () => {
  const missing = slots.find(slot => !slot.data);
  if (missing) {
    if (!missing.error.textContent) problem(missing,'Choose a snapshot to compare.');
    missing.input.focus();
    return;
  }
  display(before.data,after.data,false);
};
byId('example').onclick = () => display(samples[0],samples[1],true);
back.onclick = () => {
  byId('result').hidden = true;
  output.replaceChildren();
  save.onclick = null;
  byId('start').hidden = false;
  before.input.focus();
  window.scrollTo(0,0);
};
