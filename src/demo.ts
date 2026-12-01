import { sealKeysFromSeed, signRecipientCard } from '@qorechain/qoreseal'
import { addressFromBytes, addressFromPublicKey, classicalKeyFromPrivate } from '@qorechain/qoresign'
import { mldsa87 } from '@qorechain/pqc'
import { DEMO } from './network.ts'
import type { Voice } from './score.ts'

// Public, reproducible test inputs, used only with the local fixture network.
const fixture = (marker: number) => new Uint8Array(32).fill(marker)

function makeMusician(marker: number) {
  const keys = sealKeysFromSeed(fixture(marker))
  const classicalKey = classicalKeyFromPrivate(fixture(marker + 16))
  const pqKey = mldsa87.keygen(fixture(marker + 32))
  const address = addressFromPublicKey(classicalKey.publicKey, 'secp256k1').bech32
  const card = signRecipientCard({
    chainId: DEMO, address, keys, classicalKey, pqKey, issuedAt: '2026-12-01T00:00:00Z',
  })
  classicalKey.privateKey.fill(0)
  pqKey.secretKey.fill(0)
  return { keys, address, card, pqPublic: pqKey.publicKey }
}

export const musicians = [makeMusician(1), makeMusician(2)]
export const emptyAddress = addressFromBytes(new Uint8Array(20).fill(0x47)).bech32

export async function fixtureFetch(input: string | URL, mismatch = false): Promise<Response> {
  const path = new URL(input).pathname
  const address = path.split('/').at(-1)
  const record = musicians.find(musician => musician.address === address)
  const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  if (path.startsWith('/qorechain/pqc/v1/kem/')) {
    return Response.json(record ? {
      found: true,
      key: { address, algorithm_id: 2, algorithm_name: 'ML-KEM-1024',
        public_key: base64(record.keys.mlkemPublicKey), registered_height: '1' },
    } : { found: false, key: null })
  }
  if (path.startsWith('/qorechain/pqc/v1/account/') && record) {
    const key = mismatch ? musicians[1].pqPublic : record.pqPublic
    return Response.json({
      found: true, account: { address, algorithm_id: 1, public_key: base64(key) },
    })
  }
  return new Response(null, { status: 404 })
}

export const demoFetch = (input: string | URL) => fixtureFetch(input)
export const mismatchFetch = (input: string | URL) => fixtureFetch(input, true)

export function demoKeys(voice: Voice) {
  return musicians[voice].keys
}
