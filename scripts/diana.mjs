// Flow adapted from QoreSeal register-and-encrypt and QoreSign register-and-send.
// Upstream examples © QoreChain Association, Apache-2.0. See NOTICE and NOTES.md.
import { encodeSecp256k1Pubkey } from '@cosmjs/amino'
import { encodePubkey, makeAuthInfoBytes } from '@cosmjs/proto-signing'
import { TxBody } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import {
  addressFromPublicKey, deriveCanonicalPqKey, deriveClassicalKey, signHybrid,
} from '@qorechain/qoresign'
import {
  broadcastTx, resolveSignBytesVersion, simulateTx, submitWithSignBytesFallback,
} from '@qorechain/qoresign/network'
import { describeKemRegistryError } from '@qorechain/qoreseal'
import { DIANA, REST } from '../src/network.ts'

export function testnetMnemonic() {
  const value = process.env.QORECHAIN_MNEMONIC
  if (!value?.trim()) throw new Error('Set QORECHAIN_MNEMONIC to your fresh testnet-only mnemonic before running this script.')
  return value
}

export function signerAt(mnemonic, index) {
  const classicalKey = deriveClassicalKey({ mnemonic, index })
  const address = addressFromPublicKey(classicalKey.publicKey, 'secp256k1').bech32
  return { address, classicalKey }
}

export function addPqKey(signer, mnemonic) {
  const pqKey = deriveCanonicalPqKey({ mnemonic, address: signer.address })
  return { ...signer, pqKey }
}

export const timedFetch = (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })

async function accountInfo(address) {
  const response = await timedFetch(`${REST}/cosmos/auth/v1beta1/account_info/${address}`)
  if (response.status === 404) throw new Error(`Fund ${address} from the Diana faucet first.`)
  if (!response.ok) throw new Error(`Diana account lookup failed (HTTP ${response.status}).`)
  const { info } = await response.json()
  if (info?.account_number === undefined) throw new Error(`Fund ${address} from the Diana faucet first.`)
  return { accountNumber: BigInt(info.account_number), sequence: BigInt(info.sequence ?? '0') }
}

export async function waitForReceipt(hash) {
  if (!/^[0-9A-Fa-f]{64}$/.test(hash)) throw new Error('Diana did not return a transaction hash.')
  for (let i = 0; i < 40; i += 1) {
    const response = await timedFetch(`${REST}/cosmos/tx/v1beta1/txs/${hash}`)
    if (response.ok) {
      const data = await response.json()
      const tx = data.tx_response
      if (tx?.txhash?.toUpperCase() !== hash.toUpperCase() || !/^[1-9]\d*$/.test(tx.height)) {
        throw new Error(`Invalid receipt for ${hash}.`)
      }
      if (tx.code !== 0) {
        throw new Error(`Diana rejected ${hash} in block ${tx.height}: ${tx.codespace} ${tx.code} ${tx.raw_log ?? ''}`)
      }
      return tx
    }
    if (response.status !== 404 && response.status !== 429 && response.status < 500) {
      throw new Error(`Diana receipt request failed (HTTP ${response.status}) for ${hash}.`)
    }
    await new Promise(resolve => setTimeout(resolve, 1500))
  }
  throw new Error(`Diana has not confirmed ${hash}. Check the hash before trying again.`)
}

export async function send(signer, message, { memo = '', mode = 'hybrid' } = {}) {
  const net = { rest: REST, fetch: timedFetch }
  const { address, classicalKey, pqKey } = signer
  const { accountNumber, sequence } = await accountInfo(address)
  const bodyBytes = TxBody.encode(TxBody.fromPartial({ messages: [message], memo })).finish()
  const sign = (gas, signBytesVersion) => signHybrid({
    chainId: DIANA, accountNumber, bodyBytes, classicalKey, pqKey, mode, signBytesVersion,
    authInfoBytes: makeAuthInfoBytes(
      [{ pubkey: encodePubkey(encodeSecp256k1Pubkey(classicalKey.publicKey)), sequence }],
      [{ denom: 'uqor', amount: ((gas + 9n) / 10n).toString() }],
      Number(gas), undefined, undefined, 1,
    ),
  }).txBytes
  const signBytesVersion = mode === 'hybrid' ? await resolveSignBytesVersion({ ...net, chainId: DIANA }) : undefined
  const sim = await simulateTx({ ...net, txBytes: sign(800_000n, signBytesVersion) })
  const gas = sim.suggestedGasLimit
  const result = mode === 'classicalOnly'
    ? await broadcastTx({ ...net, txBytes: sign(gas) })
    : await submitWithSignBytesFallback({
        ...net, chainId: DIANA, signBytesVersion, sign: version => sign(gas, version),
      })
  if (result.code !== 0) {
    const why = describeKemRegistryError(result.codespace, result.code) ?? result.log
    throw new Error(`Diana refused the transaction: ${result.codespace} ${result.code} ${why}`)
  }
  console.log(`Broadcast ${result.txhash}. Waiting for a committed Diana receipt…`)
  return waitForReceipt(result.txhash)
}

export function clearSigner(signer) {
  signer.classicalKey.privateKey.fill(0)
  signer.pqKey?.secretKey.fill(0)
}

export function reportError(error) {
  console.error(error instanceof Error ? error.message : 'Diana operation failed.')
  process.exitCode = 1
}
