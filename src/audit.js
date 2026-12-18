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
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password || target.hash)
      throw Error('expected HTTPS without credentials or fragment');
    return {name, url: target.href, amount: units(price, decimals)};
  });
}

export function compare(policy, route, challenge) {
  const problems = [];
  if (challenge?.x402Version !== 2) problems.push('x402Version');
  if (!Array.isArray(challenge?.accepts) || !challenge.accepts.length)
    return [...problems, 'accepts'];
  const expected = {scheme: 'exact', network: policy.network, amount: route.amount,
    asset: policy.asset, payTo: policy.payTo};
  for (const [i, offer] of challenge.accepts.entries()) {
    for (const [key, value] of Object.entries(expected)) {
      const got = offer?.[key];
      const match = key === 'asset' || key === 'payTo'
        ? address(got) && got.toLowerCase() === value.toLowerCase()
        : got === value;
      if (!match) problems.push('accepts[' + i + '].' + key);
    }
  }
  return problems;
}
