const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const badge = (text, tone) => `<b class="tag ${tone}">${escape(text)}</b>`;
const networkName = network => network === 'eip155:2368' ? 'Kite Testnet' : 'Kite Mainnet';
const timestamp = date => new Date(date).toISOString().slice(0,-1).replace('T',' ') + ' UTC';

const labels = {
  amount:'Price', payTo:'Recipient', asset:'Payment token', network:'Payment network',
  scheme:'Payment method', decimals:'Token units', maxTimeoutSeconds:'Payment time limit',
  'resource.url':'Requested endpoint', x402Version:'Quote format', extra:'Payment information',
  extensions:'Payment information', accepts:'Payment options', challenge:'Quote'
};
const tones = {critical:'red',high:'orange',medium:'gold',low:'blue'};

function price(atomic, decimals) {
  if (decimals === 0) return atomic;
  const digits = atomic.padStart(decimals + 1,'0');
  const fraction = digits.slice(-decimals).replace(/0+$/, '');
  return digits.slice(0,-decimals) + (fraction ? '.' + fraction : '');
}

function changeRows(changes, invalidPrices) {
  const order = ['critical','high','medium','low'];
  return [...changes].sort((a,b) => order.indexOf(a.severity) - order.indexOf(b.severity)).map(c => {
    const parts = [];
    if (c.status === 'added') parts.push('New endpoint');
    if (c.status === 'removed') parts.push('Endpoint removed');
    if (c.status === 'unavailable') parts.push('Quote unavailable');
    if (c.status === 'countChanged') parts.push('Payment options ' + c.before + ' → ' + c.after);
    for (const field of c.field ? [c.field] : c.fields ?? []) {
      parts.push(field === 'amount' && invalidPrices?.has(c.name) ? 'Invalid amount' : labels[field] + ' changed');
    }
    return `<li><strong>${escape(c.name ?? 'Network')}</strong><span>${escape(parts.join(' · '))}</span>
      ${badge(c.severity,tones[c.severity])}</li>`;
  }).join('');
}

function changeList(changes, invalidPrices) {
  if (!changes?.length) return '';
  return `<section><h2>Changes</h2><ul>${changeRows(changes, invalidPrices)}</ul></section>`;
}

function headline(title, action, tone, mode) {
  return `<header class="${tone}">${mode ? `<div class="mode">${escape(mode)}</div>` : ''}<h1>${escape(title)}</h1><p>${escape(action)}</p></header>`;
}

function offlineView({ok,before,after,changes}, mode) {
  const title = ok ? 'No observed changes' : changes.length + (changes.length === 1 ? ' change' : ' changes') + ' to review';
  const reversed = Date.parse(before.createdAt) > Date.parse(after.createdAt);
  const action = ok ? 'Run a live check for current prices.' :
    changes.some(c => c.fields?.includes('payTo')) ? 'Verify the recipient before accepting payments.' :
    changes.some(c => c.fields?.includes('amount')) ? 'Snapshots show which prices changed without storing amounts.' :
    'Review the flagged terms before accepting payments.';
  const note = reversed ? 'Reverse order. The first snapshot is newer. ' + action : action;
  const sources = [before,after].map((source,i) =>
    `<div><strong>${i ? 'After' : 'Before'}</strong><time>${timestamp(source.createdAt)}</time>
      ${networkName(source.network)}<span class="count">${source.routeCount} ${source.routeCount === 1 ? 'endpoint' : 'endpoints'}</span></div>`);
  return headline(title,note,ok && !reversed ? 'good' : 'review',mode) + changeList(changes) +
    `<section class="sources">${sources.join('')}</section>`;
}

function httpProblem(status) {
  if (status >= 200 && status < 300) return 'Check payment settings';
  if (status === 401 || status === 403) return 'Access denied';
  if (status === 404) return 'Check endpoint';
  if (status === 429) return 'Rate limited';
  if (status >= 500) return 'Service unavailable';
  return 'Expected HTTP 402';
}

function invalidAmount(row) {
  return row.amountIssues?.some(item => item.reason === 'invalid');
}

function issueNames(row) {
  if (row.error) {
    if (row.httpStatus !== undefined) return 'HTTP ' + row.httpStatus + ' · ' + httpProblem(row.httpStatus);
    if (row.error === 'timeout') return 'Request timed out';
    if (row.error.startsWith('expected 402')) return 'No payment request';
    return row.error === 'request failed' ? 'Endpoint unreachable' : 'Unreadable quote';
  }
  const names = row.issues.filter(issue => !row.amountIssues || !issue.endsWith('.amount')).map(issue => {
    const key = issue.replace(/^accepts\[\d+\]\./,'');
    return (labels[key] ?? 'Payment option') + (key === 'amount' ? ' mismatch' : ' needs review');
  });
  if (row.amountIssues) {
    const invalid = row.amountIssues.filter(item => item.reason === 'invalid');
    if (invalid.length === 1) names.push('Option ' + (invalid[0].index + 1) + ' · Invalid amount');
    if (invalid.length > 1) names.push(invalid.length + ' invalid amounts');
    if (row.amountIssues.some(item => item.reason === 'mismatch')) names.push('Price mismatch');
  }
  return [...new Set(names)].join(' · ');
}

function liveHeadline({chain,ok,changes}, failed) {
  if (chain.error === 'token decimals mismatch')
    return headline('Prices cannot be verified',
      `Expected ${chain.expectedDecimals} decimals, found ${chain.decimals}. Check the token settings.`, 'stop');
  if (chain.error) return headline('Network check failed',
    chain.error === 'chain ID mismatch' ? 'Check the selected network before accepting payments.' :
    'Run the check again before relying on these prices.', 'stop');
  if (failed.length) {
    const has = key => failed.some(row => row.issues?.some(issue => issue.endsWith('.'+key)));
    if (has('payTo')) return headline('Unexpected payment recipient','Verify the receiving address before accepting payments.','stop');
    if (has('asset') || has('network')) return headline('Payment currency needs review',
      'Confirm the network and token before using these quotes.','stop');
    if (failed.some(invalidAmount)) return headline('Invalid quote amount',
      'Check the amount format in the flagged payment options.', 'stop');
    if (has('amount')) {
      const [row] = failed;
      const actual = row.quotedAtomic;
      const comparable = failed.length === 1 && row.issues.length === 1 && actual?.length === 1 &&
        actual[0] !== row.expectedAtomic;
      const title = comparable ? row.name + (BigInt(actual[0]) > BigInt(row.expectedAtomic) ?
        ' costs more than expected' : ' costs less than expected') : 'Quoted price differs';
      return headline(title,'Confirm the price before accepting payments.','stop');
    }
    return headline('Some quotes could not be confirmed','Check the flagged endpoints and try again.','stop');
  }
  if (!ok && changes?.length) return headline('Payment terms changed',
    'The current checks passed. Confirm the changes before using the new quotes.','review');
  return headline('All quotes match','The prices, tokens and recipients match your settings.','good');
}

function liveView(report) {
  const {chain, results, changes} = report;
  const failed = results.filter(row => row.error || row.issues.length);
  const passed = results.filter(row => row.issues?.length === 0);
  const rows = [...failed,...passed].map(row => {
    const problem = issueNames(row);
    const verified = !chain.error && !row.error && row.issues.every(i => /\.(amount|payTo|maxTimeoutSeconds)$/.test(i));
    const showPrice = verified && row.expectedAtomic;
    const amounts = showPrice ? (row.quotedAtomic ?? [row.expectedAtomic]) : [];
    // With incomplete evidence, show only actual deviations, never a false equal pair.
    const displayed = invalidAmount(row) ? amounts.filter(amount => amount !== row.expectedAtomic) : amounts;
    const values = displayed.map(amount => price(amount,chain.decimals));
    const expected = showPrice ? price(row.expectedAtomic,chain.decimals) : '—';
    const status = problem ? badge(problem,'red') : chain.error ? badge('Unverified','gold') : badge('Matched','green');
    return `<li><strong>${escape(row.name)}</strong><span data-label="Expected">${escape(expected)}</span>
      <span data-label="Quoted">${escape(values.join(' / ') || '—')}</span>${status}</li>`;
  });
  return liveHeadline(report,failed) +
    `<section><h2>Endpoint prices <small>in tokens</small></h2>
    <ul class="prices"><li class="columns"><span>Endpoint</span><span>Expected</span><span>Quoted</span><span>Result</span></li>
    ${rows.join('')}</ul></section>` + changeList(changes, new Set(failed.filter(invalidAmount).map(row => row.name)));
}

// Use a field allowlist so arbitrary server data never enters the report.
function technical(report) {
  const lines = [];
  if (report.mode === 'offline') {
    for (const source of [report.before,report.after])
      lines.push([source.createdAt,source.network,source.decimals+' decimals'].join(' · '));
  } else {
    const {chain,results} = report;
    lines.push(report.ok ? 'Audit passed' : 'Audit failed',report.network,
      chain.error || 'Chain ID '+chain.chainId+' · '+chain.decimals+' decimals',
      'Route policy checks '+results.filter(r => r.issues?.length === 0).length+' / '+results.length);
    if (chain.expectedDecimals !== undefined)
      lines.push('Expected '+chain.expectedDecimals+' decimals, found '+chain.decimals);
    for (const r of results) {
      lines.push([r.name,r.error || r.issues.join(', ') || 'OK',
        r.expectedAtomic && 'expectedAtomic '+r.expectedAtomic,
        r.quotedAtomic?.length && 'quotedAtomic '+r.quotedAtomic.join(', ')].filter(Boolean).join(' · '));
      for (const issue of r.amountIssues ?? []) {
        lines.push('Option ' + (issue.index + 1) + ' · ' + issue.reason +
          (issue.quotedAtomic ? ' · quotedAtomic ' + issue.quotedAtomic : ''));
      }
    }
  }
  for (const c of report.changes ?? [])
    lines.push([c.severity,c.name,c.status,c.field,...(c.fields ?? [])].filter(Boolean).join(' · '));
  return `<details><summary>Technical details</summary><pre>${escape(lines.join('\n'))}</pre></details>`;
}

export function reportBody(report, example = false) {
  if (report.mode === 'offline') {
    return offlineView(report, (example ? 'Example · ' : '') + 'Offline comparison') + technical(report);
  }
  return `<div class="mode">Live check · ${networkName(report.network)}</div>` + liveView(report) + technical(report);
}

export const brand = '<div class="brand"><i aria-hidden="true"></i>Kite Quote Audit</div>';

export function render(report, example = false) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kite Quote Audit · ${report.ok ? 'Matched' : 'Review required'}</title>
<style>${styles}</style></head><body><main>
<div class="bar">${brand}<time>${timestamp(new Date())}</time></div>
${reportBody(report,example)}</main></body></html>`;
}

export const styles = `
*{box-sizing:border-box}
body{margin:0;background:#f3f6f7;color:#132d39;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:920px;width:92%;margin:clamp(16px,5vh,56px) auto}
.bar,.brand{display:flex;align-items:center;gap:12px}
.bar{justify-content:space-between;flex-wrap:wrap;padding:0 0 24px}
.brand{font-size:19px;font-weight:720;letter-spacing:-.04em}
i{width:18px;height:20px;background:#007860;transform:skew(-22deg);box-shadow:5px 0 #70e7bb;margin:0 6px 0 4px}
time,small,.mode,.columns,.sources{font-size:14px;color:#506670;font-weight:450}
time{font-variant-numeric:tabular-nums}
.mode{margin:12px 0 8px;font-weight:600}
header,section,details{background:white;border:1px solid #d8e2e5;border-radius:16px;padding:clamp(16px,3vw,30px);margin-bottom:16px}
header{background:#102e3b;color:#fff;border:0;border-top:5px solid #63d7ad;padding-block:clamp(24px,4vw,40px)}
header .mode{color:#c2e6df;margin:0 0 6px}
.stop{border-color:#ff8672}.review{border-color:#ffbd65}
h1,h2,p,ul,pre{margin:0}
h1{font-size:clamp(29px,4.6vw,46px);letter-spacing:-.045em;line-height:1.1;font-weight:680;text-wrap:balance}
h2{font-size:19px;letter-spacing:-.025em;margin-bottom:16px}
small{letter-spacing:0;margin-left:4px}
p{margin-top:12px;color:#d9e8ec;max-width:64ch}
ul{list-style:none;padding:0}
li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr) minmax(100px,auto);gap:16px;align-items:center;border-top:1px solid #e2e9eb;padding:17px 0}
li:last-child{padding-bottom:0}
.prices li{grid-template-columns:1fr 1fr 1fr 1.3fr;font-variant-numeric:tabular-nums}
li.columns{padding:0 0 10px;border:0}
.columns span:last-child{text-align:right}
.tag{font-size:13px;padding:5px 10px;line-height:1.45;font-weight:650;justify-self:end;border-radius:6px;max-width:100%}
.green{background:#d6f7eb;color:#00604d}.red{background:#ffe4e1;color:#992532}
.orange{background:#ffebd9;color:#8f3900}.gold{background:#fff1c6;color:#704800}.blue{background:#e6efff;color:#245394}
.sources{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.count:before{content:' · '}
.sources strong,.sources time{display:block;color:#132d39}
.sources strong{font-size:16px;margin-bottom:5px}
details{padding-block:0}
summary{cursor:pointer;padding:17px 0;font-size:15px;font-weight:600;color:#445c65}
summary:hover{color:#00745d}summary:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #168472;outline-offset:3px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.65 ui-monospace,monospace;padding:0 0 18px}
@media(max-width:680px){
.bar{padding-bottom:12px;gap:6px}
.bar time{font-size:12px}
li,.prices li{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px 8px}
li span:not([data-label]){grid-column:1/-1}
.tag{grid-area:1/2;text-align:right}
.prices .columns{display:none}
[data-label]:before{content:attr(data-label);display:block;font-size:13px;color:#506670}
.sources{gap:10px;font-size:13px}
.sources time{font-size:13px;text-wrap:balance}
.count{display:block}.count:before{content:none}
}
@media print{body,header,p{background:white;color:black}main{width:100%;margin:0}li,header{break-inside:avoid}}
`;
