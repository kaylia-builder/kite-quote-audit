export const chains = new Map([
  ['eip155:2368', 'https://rpc-testnet.gokite.ai'],
  ['eip155:2366', 'https://rpc.gokite.ai']
]);

export const fields = ['resource.url','scheme','network','asset','payTo','amount','maxTimeoutSeconds'];

export function validate(snapshot) {
  const {version, createdAt, network, decimals, routes} = snapshot;
  if (version !== 1 || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
      new Date(createdAt).toISOString() !== createdAt ||
      !chains.has(network) || !Number.isInteger(decimals) || decimals < 0 || decimals > 36 ||
      !Array.isArray(routes) || !routes.length || routes.length > 50) throw Error('invalid baseline');
  const names = new Set();
  for (const {name, count, hashes} of routes) {
    if (typeof name !== 'string' || !/^[\w-]{1,48}$/.test(name) || names.has(name) ||
        !Number.isSafeInteger(count) || count < 1 ||
        ![...fields,'timeoutList'].every(key => typeof hashes?.[key] === 'string' && /^[a-f0-9]{64}$/.test(hashes[key])))
      throw Error('invalid baseline route');
    names.add(name);
  }
  return snapshot;
}

const levels = ['critical','high','medium','low'];
const risk = {
  payTo:'critical', network:'critical', asset:'critical', scheme:'critical', decimals:'critical',
  amount:'high', 'resource.url':'high', unavailable:'high', removed:'high',
  added:'medium', countChanged:'medium', maxTimeoutSeconds:'low'
};

export function highestSeverity(changes) {
  return levels.find(level => changes.some(change => change.severity === level)) ?? null;
}

function classify(change) {
  const keys = [...(change.fields ?? [])];
  if (change.status !== 'changed') keys.push(change.field ?? change.status);
  return {...change, severity:levels.find(level => keys.some(key => risk[key] === level))};
}

function summary({createdAt, network, decimals, routes}) {
  return {createdAt:new Date(createdAt).toISOString(), network, decimals, routeCount:routes.length};
}

export function compareSnapshots(previous, current) {
  validate(previous);
  validate(current);
  const changes = compareTerms(previous, current);
  return {mode:'offline', ok:changes.length === 0, before:summary(previous), after:summary(current),
    highestSeverity:highestSeverity(changes), changes};
}

export function compareTerms(previous, current) {
  const changes = [];
  if (previous.network !== current.network) changes.push({field:'network'});
  if (current.decimals !== undefined && previous.decimals !== current.decimals)
    changes.push({field:'decimals'});
  const old = new Map(previous.routes.map(row => [row.name,row]));
  for (const after of current.routes) {
    const {name} = after;
    const before = old.get(name);
    old.delete(name);
    if (!before) changes.push({name,status:'added'});
    else if (!after.hashes) changes.push({name,status:'unavailable'});
    else {
      const changed = fields.filter(key => before.hashes[key] !== after.hashes[key]);
      if (before.count !== after.count)
        changes.push({name,status:'countChanged',before:before.count,after:after.count,
          fields:changed});
      else {
        if (before.hashes.timeoutList !== after.hashes.timeoutList && !changed.includes('maxTimeoutSeconds'))
          changed.push('maxTimeoutSeconds');
        if (changed.length) changes.push({name,status:'changed',fields:changed});
      }
    }
  }
  for (const name of old.keys()) changes.push({name,status:'removed'});
  return changes.map(classify);
}
