import {chains, compare, compile} from './audit.js';

class Failure extends Error {}
function reason(error) {
  return error instanceof Failure ? error.message :
    error.name === 'TimeoutError' ? 'timeout' : 'request failed';
}

async function rpc(send, url, method, params) {
  const response = await send(url, {
    method: 'POST', headers: {'content-type':'application/json'},
    body: JSON.stringify({jsonrpc:'2.0', id:1, method, params})
  });
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw new Failure(method + ' HTTP ' + response.status);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8192) throw new Failure('oversize RPC response');
    chunks.push(chunk);
  }
  const reply = JSON.parse(Buffer.concat(chunks).toString());
  if (reply?.jsonrpc !== '2.0' || reply.id !== 1 || 'error' in reply || typeof reply.result !== 'string')
    throw new Failure(method + ' invalid response');
  return reply.result;
}

async function inspectChain(send, policy) {
  const endpoint = chains.get(policy.network);
  const id = await rpc(send, endpoint, 'eth_chainId', []);
  if (id !== '0x' + Number(policy.network.split(':')[1]).toString(16))
    throw new Failure('chain ID mismatch');
  const value = await rpc(send, endpoint, 'eth_call', [
    {to:policy.asset, data:'0x313ce567'}, 'latest'
  ]);
  if (!/^0x[0-9a-fA-F]{64}$/.test(value) || BigInt(value) > 255n)
    throw new Failure('invalid token decimals');
  const decimals = Number(BigInt(value));
  if (decimals !== policy.decimals)
    return {chainId:id, decimals, expectedDecimals:policy.decimals, error:'token decimals mismatch'};
  return {chainId:id, decimals};
}

async function quote(send, route) {
  const response = await send(route.url, {method:'GET'});
  void response.body?.cancel().catch(() => {});
  if (response.status !== 402) {
    const error = new Failure('expected 402, received ' + response.status);
    error.httpStatus = response.status;
    throw error;
  }
  const raw = response.headers.get('payment-required');
  if (!raw || raw.length > 16384) throw new Failure('missing or oversize payment-required');
  try {
    const bytes = Buffer.from(raw, 'base64');
    if (bytes.toString('base64') !== raw) throw Error();
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  } catch {
    throw new Failure('invalid payment-required');
  }
}

// Keep the original aggregate for CLI consumers, but never attribute a valid
// sibling's price to an option with an invalid amount or a different currency.
function priceEvidence(policy, route, offers) {
  const amounts = new Set();
  const amountIssues = [];
  for (const [index, offer] of offers.entries()) {
    if (!offer || typeof offer !== 'object' || Array.isArray(offer)) continue;
    const {network, asset, amount} = offer;
    if (typeof amount !== 'string' || !/^(0|[1-9]\d{0,77})$/.test(amount) || BigInt(amount) >= 2n ** 256n) {
      amountIssues.push({index, reason:'invalid'});
    } else if (network !== policy.network || typeof asset !== 'string' ||
        asset.toLowerCase() !== policy.asset.toLowerCase()) {
      if (amount !== route.amount) amountIssues.push({index, reason:'currency'});
    } else {
      amounts.add(amount);
      if (amount !== route.amount) amountIssues.push({index, reason:'mismatch', quotedAtomic:amount});
    }
  }
  return {quotedAtomic:[...amounts], amountIssues};
}

export async function audit(policy, timeout = 12000, fetcher = fetch, observe) {
  const routes = compile(policy);
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 60000) throw Error('invalid timeout');
  const send = (url, init) => fetcher(url, {...init, redirect:'error', signal:AbortSignal.timeout(timeout)});
  let chain;
  try { chain = await inspectChain(send, policy); }
  catch (error) { chain = {error:reason(error)}; }
  const results = [];
  for (const route of routes) {
    try {
      const challenge = await quote(send, route);
      const issues = compare(policy, route, challenge);
      observe?.(route.name, challenge);
      const result = {name:route.name, expectedAtomic:route.amount, issues};
      if (issues.some(issue => issue.endsWith('.amount'))) {
        Object.assign(result, priceEvidence(policy, route, challenge.accepts));
      }
      results.push(result);
    } catch (error) {
      const result = {name:route.name, error:reason(error)};
      if (error instanceof Failure && error.httpStatus !== undefined) result.httpStatus = error.httpStatus;
      results.push(result);
    }
  }
  const ok = !chain.error && results.every(row => row.issues?.length === 0);
  return {ok, network:policy.network, chain, results};
}
