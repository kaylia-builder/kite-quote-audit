// The policy editor only prepares files. Network access stays in the CLI.
const builder = byId('builder');
const form = byId('policy');
const endpoints = byId('routes');
const feedback = byId('feedback');
const settings = ['network','decimals','asset','payTo'];
let nextId = 0;
let submitted = false;
let importRevision = 0;
const policyFile = byId('policy-file');
const importError = byId('import-error');
const importStatus = byId('import-status');

function clearImport() {
  importRevision++;
  importError.textContent = importStatus.textContent = '';
}

byId('open-builder').onclick = () => {
  byId('start').hidden = true;
  builder.hidden = false;
  builder.querySelector('h1').focus();
  window.scrollTo(0,0);
};
byId('close-builder').onclick = () => {
  clearImport();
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
  clearImport();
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
function replacePolicy(policy,source) {
  const dirty = endpoints.children.length > 1 || byId('network').value !== samplePolicy.network ||
    [...form.querySelectorAll('input')].some(input => input.value);
  if (dirty && !window.confirm('Replace the current policy with '+source+'?')) return false;
  for (const key of settings) {
    byId(key).value = policy[key];
    delete byId(key).dataset.touched;
  }
  submitted = false;
  endpoints.replaceChildren();
  policy.routes.forEach(addEndpoint);
  updatePolicy();
  byId('network').focus();
  return true;
}

byId('fill-example').onclick = () => {
  clearImport();
  replacePolicy(samplePolicy,'the testnet example');
};

function importProblem(policy) {
  if (policy?.version === 1 && policy.createdAt)
    return 'This is a snapshot. Choose a policy file instead.';
  const [issue] = inspectPolicy(policy,chains).errors;
  if (issue) return issue.path+' — '+issue.message;
  // Reject anything the form would silently discard or change on export.
  if (Object.keys(policy).some(key => !settings.includes(key) && key !== 'routes') ||
      policy.routes.some(route => Object.keys(route).some(key => !['name','url','price'].includes(key))))
    return 'This policy contains extra fields the editor cannot preserve.';
  if (policy.routes.some(({url}) => url !== url.trim() || /[\r\n]/.test(url)))
    return 'Remove line breaks and surrounding spaces from endpoint URLs.';
}

byId('import-policy').onclick = () => policyFile.click();
policyFile.onchange = async () => {
  const file = policyFile.files[0];
  if (!file) return;
  policyFile.value = '';
  clearImport();
  const revision = importRevision;
  if (file.size > 1024*1024) {
    importError.textContent = 'Choose a policy no larger than 1 MiB.';
    return;
  }
  let policy;
  try {
    const text = await file.text();
    if (revision !== importRevision) return;
    policy = JSON.parse(text);
  } catch {
    if (revision === importRevision) importError.textContent = 'Choose a readable JSON policy file.';
    return;
  }
  const problem = importProblem(policy);
  if (problem) {
    importError.textContent = problem;
    return;
  }
  if (replacePolicy(policy,'the selected file'))
    importStatus.textContent = 'Policy imported. Verify addresses and endpoints before running the CLI.';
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
