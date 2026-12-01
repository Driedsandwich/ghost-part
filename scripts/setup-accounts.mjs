// Register the three indexed Cosmos-native accounts on Diana. The only files
// written by this script are public, signed QoreSeal recipient cards.
import { mkdir, writeFile } from 'node:fs/promises'
import { buildRegisterPqKeyMessage } from '@qorechain/qoresign'
import { fetchPqKeyStatus } from '@qorechain/qoresign/network'
import { buildRegisterKemKeyMessage, deriveSealKeys, signRecipientCard } from '@qorechain/qoreseal'
import { fetchKemKey } from '@qorechain/qoreseal/network'
import { DIANA, REST, digestHex } from '../src/network.ts'
import { addPqKey, clearSigner, reportError, send, signerAt, testnetMnemonic, timedFetch } from './diana.mjs'

const roles = ['Composer', 'Voice I', 'Voice II']
const cards = new URL('../cards/', import.meta.url)

async function register(mnemonic, index, signer) {
  const { address, classicalKey, pqKey } = signer
  const keys = deriveSealKeys({ mnemonic, index })
  const net = { rest: REST, address, fetch: timedFetch }
  try {
    const pq = await fetchPqKeyStatus(net)
    if (pq.registered) {
      if (pq.algorithmId !== 1 || !pq.publicKey || digestHex(pq.publicKey) !== digestHex(pqKey.publicKey)) {
        throw new Error(`${address} has a different ML-DSA key. Choose a fresh testnet-only account.`)
      }
      console.log(`  ML-DSA-87 already registered for ${address}.`)
    } else {
      const msg = buildRegisterPqKeyMessage({ chainId: DIANA, account: address, classicalPublicKey: classicalKey.publicKey, pqKey })
      const tx = await send(signer, msg, { mode: 'classicalOnly' })
      console.log(`  ML-DSA-87 committed: ${tx.txhash} at height ${tx.height}`)
    }
    const kem = await fetchKemKey(net)
    if (kem.registered) {
      if (kem.algorithmId !== 2 || !kem.publicKey || digestHex(kem.publicKey) !== digestHex(keys.mlkemPublicKey)) {
        throw new Error(`${address} has a different ML-KEM key. Choose a fresh testnet-only account.`)
      }
      console.log(`  ML-KEM-1024 already registered for ${address}.`)
    } else {
      const msg = buildRegisterKemKeyMessage({ sender: address, mlkemPublicKey: keys.mlkemPublicKey })
      const tx = await send(signer, msg)
      console.log(`  ML-KEM-1024 committed: ${tx.txhash} at height ${tx.height}`)
    }
    const card = signRecipientCard({ chainId: DIANA, address, keys, classicalKey, pqKey })
    await mkdir(cards, { recursive: true })
    const filename = `${index}-${address}.card.json`
    await writeFile(new URL(filename, cards), JSON.stringify(card, null, 2) + '\n')
    console.log(`  Public recipient card: cards/${filename}`)
  } finally {
    keys.seed.fill(0)
    keys.mlkemSecretKey.fill(0)
    keys.x25519SecretKey.fill(0)
  }
}

async function main() {
  const mnemonic = testnetMnemonic()
  const args = process.argv.slice(2)
  const addressesOnly = args[0] === '--addresses'
  if (addressesOnly) args.shift()
  if (args.length && (args.length !== 2 || args[0] !== '--only' || !/^[012]$/.test(args[1]))) {
    throw new Error('Usage: node scripts/setup-accounts.mjs [--addresses] [--only 0|1|2]')
  }
  const indexes = args.length ? [Number(args[1])] : [0, 1, 2]
  for (const index of indexes) {
    const signer = signerAt(mnemonic, index)
    try {
      console.log(`${index} ${roles[index]}: ${signer.address}`)
    } finally {
      clearSigner(signer)
    }
  }
  if (addressesOnly) return
  for (const index of indexes) {
    const signer = addPqKey(signerAt(mnemonic, index), mnemonic)
    try {
      await register(mnemonic, index, signer)
    } finally {
      clearSigner(signer)
    }
  }
}

await main().catch(reportError)
