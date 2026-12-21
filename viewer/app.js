// Compiled into one offline page with the shared comparison and reporting code.
const byId = id => document.getElementById(id);
const inputs = [byId('before'),byId('after')];
let currentReport;
let isExample;

function display(before, after, example) {
  currentReport = compareSnapshots(before, after);
  isExample = example;
  byId('output').innerHTML = reportBody(currentReport, example);
  byId('start').hidden = true;
  byId('result').hidden = false;
  byId('output').focus();
  window.scrollTo(0,0);
}

function problem(input, message) {
  input.setAttribute('aria-invalid','true');
  input.focus();
  byId('error').textContent = message;
}

for (const input of inputs) input.onchange = () => {
  input.removeAttribute('aria-invalid');
  byId('error').textContent = '';
};

byId('compare').onclick = async () => {
  const files = inputs.map(input => input.files[0]);
  const sources = [];
  const controls = [...inputs,byId('compare'),byId('example')];
  for (const control of controls) control.disabled = true;
  let error;
  for (const [i,file] of files.entries()) {
    const label = i ? 'After' : 'Before';
    if (!file) error = 'Choose the ' + label + ' snapshot.';
    else if (file.size > 1024*1024) error = label + ' exceeds the 1 MB limit.';
    else {
      try { sources.push(validate(JSON.parse(await file.text()))); }
      catch { error = label + ' needs a snapshot saved by Kite Quote Audit. Choose another file.'; }
    }
    if (error) break;
  }
  for (const control of controls) control.disabled = false;
  if (error) return problem(inputs[sources.length], error);
  display(sources[0],sources[1],false);
};

byId('example').onclick = () => display(samples[0],samples[1],true);
byId('back').onclick = () => {
  byId('output').replaceChildren();
  currentReport = null;
  byId('result').hidden = true;
  byId('start').hidden = false;
  byId('error').textContent = '';
  inputs[0].focus();
};
byId('save').onclick = () => {
  const file = new Blob([render(currentReport,isExample)], {type:'text/html'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = isExample ? 'example.audit.html' : 'comparison.audit.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
