const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const badge = (label, tone) => `<b class="${tone}">${escape(label)}</b>`;

function comparison(changes) {
  if (!changes) return '';
  const drift = changes.map(c => {
    const label = c.field || c.status;
    const count = c.status === 'countChanged' ? ' '+c.before+' → '+c.after : '';
    const detail = [label + count,...(c.fields ?? [])].join(' · ');
    const tone = ({critical:'red',high:'orange',medium:'gold',low:'blue'})[c.severity];
    return `<li>${badge(c.severity,tone)} <strong>${escape(c.name ?? 'Chain')}</strong> <span>${escape(detail)}</span></li>`;
  });
  return `<section><h2>Baseline comparison</h2>${drift.length ? '<ul>'+drift.join('')+'</ul>' : 'No observed changes'}</section>`;
}

function offlineView({ok, before, after, changes}) {
  const sources = [before, after].map((source, index) =>
    `<div><strong>${index ? 'After' : 'Before'}</strong><time>${escape(source.createdAt)}</time>
      ${escape(source.network)} · ${escape(source.decimals)} decimals</div>`);
  return {
    title:ok ? 'No drift detected' : 'Quote drift detected',
    context:'Offline comparison of saved snapshots. No live chain or route checks were run.',
    metrics:[['Routes before', before.routeCount], ['Routes after', after.routeCount]],
    content:comparison(changes) + `<section><h2>Snapshot details</h2><div class="sources">${sources.join('')}</div></section>`
  };
}

function liveView({ok, network, results, changes, chain}) {
  const passed = results.filter(row => row.issues?.length === 0).length;
  const rows = results.map(row => {
    const problem = row.error || row.issues?.join(', ');
    return `<tr><td>${escape(row.name)}</td><td>${badge(problem?'Fail':'Pass',problem?'red':'green')}</td>
      <td>${escape(row.expectedAtomic ?? '—')}</td><td>${escape(problem || 'Matched')}</td></tr>`;
  });
  return {
    title:ok ? 'Audit passed' : 'Audit failed',
    metrics:[['Network', network], ['Policy checks', passed + ' / ' + results.length]],
    content:`<section><h2>Chain verification</h2>${chain.error ? badge('Failed','red')+' '+escape(chain.error) :
badge('Verified','green')+' Chain ID '+escape(chain.chainId)+' · Token decimals '+escape(chain.decimals)}</section>
${comparison(changes)}
<section><h2>Route policy checks</h2><table><thead><tr><th>Route</th><th>Policy</th><th>Expected atomic units</th><th>Findings</th></tr></thead>
<tbody>${rows.join('')}</tbody></table></section>`
  };
}

export function render(report) {
  const {title, context, metrics, content} = report.mode === 'offline' ? offlineView(report) : liveView(report);
  metrics.push(['Changes', report.changes?.length ?? 'Not compared'],
    ['Highest drift risk', report.changes ? report.highestSeverity ?? 'None' : '—']);
  return `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kite Quote Audit · ${escape(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f5f8;color:#142639;font:15px/1.55 system-ui}
main{width:min(94%,1000px);margin:5vh auto}header{background:#10283d;color:white;border-radius:18px;padding:clamp(20px,4vw,42px)}
nav{display:flex;gap:14px;align-items:center;flex-wrap:wrap}nav{justify-content:space-between;color:#c5d7e5;font:13px monospace}
i{display:inline-block;background:#59e3ba;width:16px;height:16px;transform:skew(-25deg);margin-right:10px}
h1{font-size:clamp(28px,5vw,46px);letter-spacing:-.04em;margin:32px 0 22px}
dl{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin:0;border-top:1px solid #385066;padding-top:22px}
dt{font-size:13px;color:#bdd1e2}dd{margin:3px 0;font-weight:600;font-size:19px}
section{background:white;padding:20px 24px;margin-top:18px;border:1px solid #dce3eb;border-radius:14px;overflow:auto}
h2{margin:0 0 12px;font-size:18px}table{width:100%;text-align:left;border-collapse:collapse;font:14px monospace}
td,th,li{border-top:1px solid #e7ebef;padding:14px 6px}th{font:13px system-ui;color:#506478}
ul{padding:0;margin:0}b{font:700 11px system-ui;text-transform:uppercase;letter-spacing:.06em;padding:5px 10px;border-radius:6px}
.green{background:#cbf7e8;color:#005441}.red{background:#ffe0e3;color:#a01330}.orange{background:#ffe6ce;color:#913800}
.gold{background:#fff1bb;color:#705000}.blue{background:#dfeeff;color:#134884}
li{display:grid;grid-template-columns:100px 28% 1fr;align-items:center;gap:12px;overflow-wrap:anywhere}
li b{justify-self:start}li span{font:14px/1.5 monospace}
.sources{display:grid;grid-template-columns:1fr 1fr;gap:16px;color:#506478;overflow-wrap:anywhere}
.sources strong,time{display:block;color:#142639}time{font:14px monospace;margin:6px 0}
p{margin:-12px 0 24px;color:#c5d7e5}
@media(max-width:700px){.sources{grid-template-columns:1fr}li{grid-template-columns:84px 1fr;gap:4px}li span{grid-column:2}dl{grid-template-columns:1fr 1fr}section{padding:14px}dd{font-size:16px}}
@media print{main{width:100%;margin:0}header,dt,nav,p{color:black;background:white}section{overflow:visible}}
</style><main>
<header><nav><span><i></i>KITE QUOTE AUDIT</span>${new Date().toISOString()}</nav>
<h1>${escape(title)}</h1>${context ? '<p>'+escape(context)+'</p>' : ''}
<dl>${metrics.map(([k,v])=>`<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl></header>
${content}</main></html>`;
}
