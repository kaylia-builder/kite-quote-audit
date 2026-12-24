import {chains} from './comparison.js';
import {address, inspectPolicy} from './policy.js';
export {chains};

export class PolicyError extends Error {}

export function compile(policy) {
  const {routes, errors} = inspectPolicy(policy, chains);
  if (errors.length) {
    const {path,message} = errors[0];
    throw new PolicyError(path + ' — ' + message);
  }
  return routes;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function compare(policy, route, challenge) {
  if (!isObject(challenge)) return ['challenge'];
  const problems = [];
  if ('extensions' in challenge && !isObject(challenge.extensions)) problems.push('extensions');
  if (challenge.x402Version !== 2) problems.push('x402Version');
  if (challenge.resource?.url !== route.url) problems.push('resource.url');
  if (!Array.isArray(challenge.accepts) || !challenge.accepts.length)
    return [...problems, 'accepts'];
  const expected = {scheme: 'exact', network: policy.network, amount: route.amount,
    asset: policy.asset, payTo: policy.payTo};
  for (const [i, offer] of challenge.accepts.entries()) {
    const path = 'accepts[' + i + ']';
    if (!isObject(offer)) {
      problems.push(path);
      continue;
    }
    if (!Number.isSafeInteger(offer.maxTimeoutSeconds) || offer.maxTimeoutSeconds <= 0)
      problems.push(path + '.maxTimeoutSeconds');
    if ('extra' in offer && !isObject(offer.extra)) problems.push(path + '.extra');
    for (const [key, value] of Object.entries(expected)) {
      const got = offer[key];
      const match = key === 'asset' || key === 'payTo'
        ? address(got) && got.toLowerCase() === value.toLowerCase()
        : got === value;
      if (!match) problems.push(path + '.' + key);
    }
  }
  return problems;
}
