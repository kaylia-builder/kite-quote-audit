import {chains} from './comparison.js';
export {chains};

function address(value) {
  return typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value);
}

function units(price, decimals) {
  if (typeof price !== 'string' || price.length > 80 || !/^(0|[1-9]\d*)(\.\d+)?$/.test(price))
    throw Error('invalid price');
  const [whole, fraction = ''] = price.split('.');
  if (fraction.length > decimals) throw Error('excess precision');
  const amount = BigInt(whole + fraction.padEnd(decimals, '0'));
  if (!amount || amount >= 2n ** 256n) throw Error('amount outside uint256');
  return String(amount);
}

export class PolicyError extends Error {}

export function compile(policy) {
  const {network, asset, payTo, decimals, routes} = policy ?? {};
  if (!chains.has(network)) throw new PolicyError('network must select Kite testnet or mainnet.');
  for (const [key, value] of Object.entries({asset, payTo}))
    if (!address(value)) throw new PolicyError(key + ' must be a nonzero 20-byte address.');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36)
    throw new PolicyError('decimals must be an integer from 0 to 36.');
  if (!Array.isArray(routes) || !routes.length || routes.length > 50)
    throw new PolicyError('routes must contain 1 to 50 endpoints.');
  const names = new Set();
  return routes.map((route, index) => {
    const {name, url, price} = route ?? {};
    const field = 'routes[' + index + '].';
    if (typeof name !== 'string' || !/^[\w-]{1,48}$/.test(name) || names.has(name))
      throw new PolicyError(field + 'name must be unique and use 1 to 48 letters, digits, underscores or hyphens.');
    names.add(name);
    const target = typeof url === 'string' && URL.parse(url);
    if (!target || target.protocol !== 'https:' || target.username || target.password || target.href.includes('#'))
      throw new PolicyError(field + 'url must use HTTPS without credentials or a fragment.');
    try { return {name, url:target.href, amount:units(price, decimals)}; }
    catch (error) { throw new PolicyError(field + 'price — ' + error.message + '.'); }
  });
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
