import { readFile, stat } from 'node:fs/promises'
import { MsgSend } from 'cosmjs-types/cosmos/bank/v1beta1/tx'
import { verifyAnchor, ANCHOR_PREFIX, BANK_SEND, DIANA, hashBytes } from '../src/network.ts'
import { readDelivery } from '../src/score.ts'
import { addPqKey, clearSigner, reportError, send, signerAt, testnetMnemonic } from './diana.mjs'

async function load(path) {
  if ((await stat(path)).size > 16_384) throw new Error('Choose a Ghost Part delivery under 16 KB.')
  const bytes = new Uint8Array(await readFile(path))
  if (bytes.byteLength > 16_384) throw new Error('Choose a Ghost Part delivery under 16 KB.')
  const delivery = readDelivery(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  return { bytes, delivery }
}

async function main() {
  const mnemonic = testnetMnemonic()
  const paths = process.argv.slice(2)
  if (paths.length !== 2) throw new Error('Usage: node scripts/publish-score.mjs voice-1.ghostpart.json voice-2.ghostpart.json')
  const [a, b] = await Promise.all(paths.map(load))
  if (a.delivery.chain !== DIANA || b.delivery.chain !== DIANA || a.delivery.id !== b.delivery.id ||
      a.delivery.voice !== 0 || b.delivery.voice !== 1 || a.delivery.recipient === b.delivery.recipient ||
      a.delivery.commitments.some((value, i) => value !== b.delivery.commitments[i])) {
    throw new Error('Provide the two matching Diana envelopes in Voice I, Voice II order.')
  }
  const hashes = await Promise.all([hashBytes(a.bytes), hashBytes(b.bytes)])
  const memo = ANCHOR_PREFIX + hashes.join(':')
  const signer = addPqKey(signerAt(mnemonic, 0), mnemonic)
  try {
    const { address } = signer
    const message = {
      typeUrl: BANK_SEND,
      value: MsgSend.encode({
        fromAddress: address, toAddress: address, amount: [{ denom: 'uqor', amount: '1' }],
      }).finish(),
    }
    const tx = await send(signer, message, { memo })
    console.log(`Committed Diana anchor: ${tx.txhash} at height ${tx.height}, composer ${address}`)
    await Promise.all([verifyAnchor(tx.txhash, a.bytes, 0), verifyAnchor(tx.txhash, b.bytes, 1)])
    console.log('Both ciphertext file hashes match the committed memo.')
  } finally {
    clearSigner(signer)
  }
}

await main().catch(reportError)
