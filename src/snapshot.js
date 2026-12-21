import {createHash} from 'node:crypto';
import {chains} from './audit.js';

const fields = ['resource.url','scheme','network','asset','payTo','amount','maxTimeoutSeconds'];

function digest(values) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

// A passing policy fixes every offer field below except timeout.
// Hash distinct values separately from offer count so a new offer cannot
// hide a receiver change. Track timeout multiplicity for equal counts.
export function fingerprint(challenge) {
  const offers = challenge?.accepts;
  if (!Array.isArray(offers) || !offers.length) return null;
  const hashes = {};
  for (const key of fields) {
    const values = key === 'resource.url' ? [challenge.resource?.url] :
      offers.map(offer => {
        const value = offer?.[key];
        if (typeof value === 'string')
          return ['asset','payTo'].includes(key) ? value.toLowerCase() : value;
        return Number.isSafeInteger(value) ? value : null;
      });
    if (key === 'resource.url' && typeof values[0] !== 'string') values[0] = null;
    values.sort();
    hashes[key] = digest([...new Set(values)]);
    if (key === 'maxTimeoutSeconds') hashes.timeoutList = digest(values);
  }
  return {count:offers.length, hashes};
}

export function validate(snapshot) {
  const {version, createdAt, network, decimals, routes} = snapshot;
  if (version !== 1 || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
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

function terms(report, observations) {
  return {network:report.network, decimals:report.chain.decimals,
    routes:report.results.map(({name}) => ({name,...observations.get(name)}))};
}

export function snapshot(report, observations) {
  if (!report.ok) throw Error('failed audit');
  return validate({version:1, createdAt:new Date().toISOString(), ...terms(report, observations)});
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

export function diff(previous, report, observations) {
  return compareTerms(previous, terms(report, observations));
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

function compareTerms(previous, current) {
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
