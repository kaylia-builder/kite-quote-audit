export function address(value) {
  return typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value);
}

function units(price, decimals) {
  if (typeof price !== 'string' || price.length > 80 || !/^(0|[1-9]\d*)(\.\d+)?$/.test(price))
    throw Error('Use a decimal price, for example 0.01.');
  if (decimals === undefined) return;
  const [whole, fraction = ''] = price.split('.');
  if (fraction.length > decimals) throw Error('Too many fractional digits for this token.');
  const amount = BigInt(whole + fraction.padEnd(decimals, '0'));
  if (!amount) throw Error('Enter a price above zero.');
  if (amount >= 2n ** 256n) throw Error('Price exceeds the uint256 limit.');
  return String(amount);
}

export const maxRoutes = 50;

// Partial amounts let the editor preview a price while other fields are blank.
// Only compile() releases routes for use by the network client.
export function inspectPolicy(policy, networks) {
  const {network, asset, payTo, decimals, routes} = policy ?? {};
  const errors = [];
  const issue = (path, message) => errors.push({path,message});
  if (!networks.has(network)) issue('network','Select Kite testnet or mainnet.');
  for (const [key,value] of Object.entries({asset,payTo})) {
    if (!address(value)) issue(key,'Enter a nonzero address with 0x and 40 hex digits.');
  }
  const precisionValid = Number.isInteger(decimals) && decimals >= 0 && decimals <= 36;
  if (!precisionValid) issue('decimals','Use a whole number from 0 to 36.');
  if (!Array.isArray(routes) || !routes.length || routes.length > maxRoutes) {
    issue('routes','Include 1 to '+maxRoutes+' endpoints.');
    return {errors,routes:[]};
  }
  const names = new Set();
  const checked = routes.map((route,index) => {
    const {name,url,price} = route ?? {};
    const field = 'routes['+index+'].';
    if (typeof name !== 'string' || !/^[\w-]{1,48}$/.test(name))
      issue(field+'name','Use 1–48 letters, digits, underscores or hyphens.');
    else if (names.has(name)) issue(field+'name','Choose a unique endpoint name.');
    names.add(name);

    let target;
    if (typeof url === 'string') {
      try { target = new URL(url); } catch { /* Report a field error below. */ }
    }
    if (!target || target.protocol !== 'https:' || target.username || target.password || target.href.includes('#'))
      issue(field+'url','Use an HTTPS URL without credentials or a fragment.');

    let amount;
    try { amount = units(price,precisionValid ? decimals : undefined); }
    catch (error) { issue(field+'price',error.message); }
    return {name,url:target?.href,amount};
  });
  return {errors,routes:checked};
}
