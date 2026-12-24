// The policy editor only prepares files. Network access stays in the CLI.
const builder = byId('builder');
const form = byId('policy');
const endpoints = byId('routes');
const feedback = byId('feedback');
const settings = ['network','decimals','asset','payTo'];
let nextId = 0;
let submitted = false;

byId('open-builder').onclick = () => {
  byId('start').hidden = true;
  builder.hidden = false;
  builder.querySelector('h1').focus();
  window.scrollTo(0,0);
};
byId('close-builder').onclick = () => {
  builder.hidden = true;
  byId('start').hidden = false;
  byId('open-builder').focus();
  window.scrollTo(0,0);
};

function addEndpoint(values = {}) {
  const row = byId('route-template').content.firstElementChild.cloneNode(true);
  const id = ++nextId;
  for (const input of row.querySelectorAll('input')) {
    const key = input.dataset.field;
    const error = input.closest('div').querySelector('.error');
    error.id = 'error-'+id+'-'+key;
    input.setAttribute('aria-describedby',error.id);
    input.value = values[key] ?? '';
  }
  row.querySelector('.remove').onclick = () => {
    const focusRow = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    updatePolicy();
    focusRow.querySelector('input').focus();
  };
  endpoints.append(row);
  return row;
}

function updatePolicy() {
  feedback.textContent = '';
  const rows = [...endpoints.children];
  byId('route-count').textContent = rows.length+' / '+maxRoutes;
  byId('add-route').disabled = rows.length >= maxRoutes;
  const controls = new Map(settings.map(key => [key,byId(key)]));
  const routes = rows.map((row,i) => {
    row.querySelector('legend').textContent = 'Endpoint '+(i+1);
    const remove = row.querySelector('.remove');
    remove.hidden = rows.length === 1;
    remove.setAttribute('aria-label','Remove endpoint '+(i+1));
    const route = {};
    for (const input of row.querySelectorAll('input')) {
      const key = input.dataset.field;
      controls.set('routes['+i+'].'+key,input);
      route[key] = input.value.trim();
    }
    return route;
  });
  const digits = byId('decimals').value.trim();
  const policy = {
    network:byId('network').value,
    asset:byId('asset').value.trim(),
    decimals:/^\d+$/.test(digits) ? Number(digits) : null,
    payTo:byId('payTo').value.trim(),
    routes
  };
  const checked = inspectPolicy(policy,chains);
  const problems = new Map(checked.errors.map(({path,message}) => [path,message]));
  for (const [key,input] of controls) {
    const error = byId(input.getAttribute('aria-describedby'));
    const message = problems.get(key);
    if (message && (submitted || input.dataset.touched)) {
      input.setAttribute('aria-invalid','true');
      error.textContent = message;
    } else {
      input.removeAttribute('aria-invalid');
      error.textContent = '';
    }
  }
  rows.forEach((row,i) => {
    row.querySelector('output').textContent = checked.routes[i]?.amount ?? '—';
  });
  const json = checked.errors.length ? null : JSON.stringify(policy,null,2)+'\n';
  byId('preview').textContent = json ?? 'Complete all fields to preview the file.';
  return json;
}

byId('add-route').onclick = () => {
  const row = addEndpoint();
  updatePolicy();
  row.querySelector('input').focus();
};
byId('fill-example').onclick = () => {
  const dirty = endpoints.children.length > 1 || byId('network').value !== samplePolicy.network ||
    [...form.querySelectorAll('input')].some(input => input.value);
  if (dirty && !window.confirm('Replace the current policy with the testnet example?')) return;
  for (const key of settings) {
    byId(key).value = samplePolicy[key];
    delete byId(key).dataset.touched;
  }
  submitted = false;
  endpoints.replaceChildren();
  samplePolicy.routes.forEach(addEndpoint);
  updatePolicy();
  byId('network').focus();
};

form.oninput = event => {
  event.target.dataset.touched = 'true';
  updatePolicy();
};
form.onsubmit = event => {
  event.preventDefault();
  submitted = true;
  const json = updatePolicy();
  feedback.classList.toggle('invalid',!json);
  if (!json) {
    feedback.textContent = 'Check the highlighted fields.';
    form.querySelector('[aria-invalid]')?.focus();
    return;
  }
  downloadFile('policy.json','application/json',json);
  feedback.textContent = 'Download requested. Run the command below to check live quotes.';
};

byId('copy-command').onclick = async () => {
  const command = byId('command');
  try {
    await navigator.clipboard.writeText(command.textContent);
    byId('copy-result').textContent = 'Command copied.';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(command);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    byId('copy-result').textContent = 'Copy the selected command manually.';
  }
};

addEndpoint();
updatePolicy();
