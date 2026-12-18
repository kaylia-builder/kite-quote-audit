export const chains = new Map([
  ['eip155:2368', 'https://rpc-testnet.gokite.ai'],
  ['eip155:2366', 'https://rpc.gokite.ai']
]);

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

export function compile(policy) {
  const {network, asset, payTo, decimals, routes} = policy;
  if (!chains.has(network) || !address(asset) || !address(payTo) ||
      !Number.isInteger(decimals) || decimals < 0 || decimals > 36 ||
      !Array.isArray(routes) || !routes.length || routes.length > 50)
    throw Error('invalid policy');
  const names = new Set();
  return routes.map(({name, url, price}) => {
    if (typeof name !== 'string' || !/^[\w-]{1,48}$/.test(name) || names.has(name))
      throw Error('invalid or duplicate route name');
    names.add(name);
    if (typeof url !== 'string') throw Error('expected a URL string');
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password || target.href.includes('#'))
      throw Error('expected HTTPS without credentials or fragment');
    return {name, url: target.href, amount: units(price, decimals)};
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
