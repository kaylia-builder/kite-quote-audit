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
  if (response.status !== 402) throw new Failure('expected 402, received ' + response.status);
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
        // Only expose bounded integers in the configured currency, never raw header data.
        const amounts = challenge.accepts.filter(offer => offer?.network === policy.network &&
          typeof offer.asset === 'string' && offer.asset.toLowerCase() === policy.asset.toLowerCase() &&
          typeof offer.amount === 'string' && /^(0|[1-9]\d{0,77})$/.test(offer.amount) &&
          BigInt(offer.amount) < 2n ** 256n).map(offer => offer.amount);
        result.quotedAtomic = [...new Set(amounts)];
      }
      results.push(result);
    } catch (error) {
      results.push({name:route.name, error:reason(error)});
    }
  }
  const ok = !chain.error && results.every(row => row.issues?.length === 0);
  return {ok, network:policy.network, chain, results};
}
