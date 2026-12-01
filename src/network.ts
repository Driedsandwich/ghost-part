import { PQC_HYBRID_TYPE_URL } from '@qorechain/qoresign'

export const DIANA = 'qorechain-diana'
export const DEMO = 'ghost-part-local'
export const REST = 'https://api-testnet.qore.host'
export const BANK_SEND = '/cosmos.bank.v1beta1.MsgSend'
export const ANCHOR_PREFIX = 'ghostpart:v1:'

export function digestHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function hashBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return digestHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

export interface Anchor {
  hash: string
  sender: string
  height: string
}

export async function verifyAnchor(
  hash: string, bytes: Uint8Array<ArrayBuffer>, voice: 0 | 1, request = globalThis.fetch,
): Promise<Anchor> {
  hash = hash.trim().toUpperCase()
  if (!/^[0-9A-F]{64}$/.test(hash)) throw new Error('Enter a 64-character Diana transaction hash.')
  const [response, digest] = await Promise.all([
    request(`${REST}/cosmos/tx/v1beta1/txs/${hash}`, { signal: AbortSignal.timeout(12_000), cache: 'no-store' }),
    hashBytes(bytes),
  ])
  if (response.status === 404) throw new Error('Diana has no committed transaction for that hash yet.')
  if (!response.ok) throw new Error(`Diana transaction lookup failed (HTTP ${response.status}).`)
  const data = await response.json()
  const receipt = data?.tx_response
  if (receipt?.code !== 0 || receipt?.txhash?.toUpperCase() !== hash || !/^[1-9]\d*$/.test(receipt.height)) {
    throw new Error('Diana did not report a successful committed transaction.')
  }
  const body = data?.tx?.body
  const message = body?.messages?.[0]
  const extension = [...(body?.extension_options ?? []), ...(body?.non_critical_extension_options ?? [])]
  if (body?.messages?.length !== 1 || message?.['@type'] !== BANK_SEND ||
      !/^qor1[0-9a-z]{38}$/.test(message.from_address) || message.from_address !== message.to_address ||
      message.amount?.length !== 1 || message.amount[0].denom !== 'uqor' || message.amount[0].amount !== '1' ||
      !extension.some(item => item?.['@type'] === PQC_HYBRID_TYPE_URL)) {
    throw new Error('This transaction is missing the Ghost Part hybrid self-transfer.')
  }
  const match = /^ghostpart:v1:([a-f0-9]{64}):([a-f0-9]{64})$/.exec(body.memo)
  if (!match || match[voice + 1] !== digest) {
    throw new Error('The Diana memo does not match the exact bytes of this part file.')
  }
  return { hash, sender: message.from_address, height: receipt.height }
}
