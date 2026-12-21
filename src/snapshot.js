import {createHash} from 'node:crypto';
import {fields, validate, compareTerms} from './comparison.js';
export {compareSnapshots, highestSeverity, validate} from './comparison.js';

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

function terms(report, observations) {
  return {network:report.network, decimals:report.chain.decimals,
    routes:report.results.map(({name}) => ({name,...observations.get(name)}))};
}

export function snapshot(report, observations) {
  if (!report.ok) throw Error('failed audit');
  return validate({version:1, createdAt:new Date().toISOString(), ...terms(report, observations)});
}

export function diff(previous, report, observations) {
  return compareTerms(previous, terms(report, observations));
}
