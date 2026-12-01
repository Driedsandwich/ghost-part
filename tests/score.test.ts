import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deriveSealKeys, envelopeFromText, envelopeToText, parseEnvelope, signRecipientCard } from '@qorechain/qoreseal'
import { addressFromPublicKey, deriveCanonicalPqKey, deriveClassicalKey, verifyHybridTx } from '@qorechain/qoresign'
import { encodeSecp256k1Pubkey } from '@cosmjs/amino'
import { encodePubkey, makeAuthInfoBytes } from '@cosmjs/proto-signing'
import { MsgSend } from 'cosmjs-types/cosmos/bank/v1beta1/tx'
import { TxBody } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import { signHybrid } from '@qorechain/qoresign'
import { demoFetch, demoKeys, emptyAddress, mismatchFetch, musicians } from '../src/demo.ts'
import { ANCHOR_PREFIX, BANK_SEND, DEMO, DIANA, hashBytes, verifyAnchor } from '../src/network.ts'
import { checkReveal, formatDelivery, openPart, readDelivery, SAMPLE, sealDuet } from '../src/score.ts'

const pair = [musicians[0], musicians[1]] as const
const sample = () => sealDuet(SAMPLE, DEMO, [...pair], demoFetch)

test('each envelope round-trips a single voice, with fresh ciphertext on reseal', async () => {
  const first = await sample()
  const second = await sample()
  for (const voice of [0, 1] as const) {
    const packet = readDelivery(formatDelivery(first[voice]))
    const envelope = parseEnvelope(envelopeFromText(packet.envelope))
    assert.equal(envelope.mode, 'hybrid')
    assert.equal(envelope.entries.length, 1)
    assert.equal(envelope.entries[0].mlkemCiphertext.length, 1568)
    assert.equal((await openPart(packet, demoKeys(voice))).title, SAMPLE.title)
    assert.deepEqual((await openPart(packet, demoKeys(voice))).notes, SAMPLE.notes[voice])
    assert.notEqual(packet.envelope, second[voice].envelope)
    await assert.rejects(() => openPart(packet, demoKeys(voice === 0 ? 1 : 0)), { code: 'NOT_A_RECIPIENT' })
  }
})

test('an address with no ML-KEM key blocks the whole sealing operation', async () => {
  await assert.rejects(() => sealDuet(SAMPLE, DEMO, [{ address: emptyAddress }, pair[1]], demoFetch), {
    code: 'KEM_KEY_NOT_REGISTERED',
  })
})

test('the registered KEM key and card are refused if the on-chain ML-DSA key differs', async () => {
  await assert.rejects(() => sealDuet(SAMPLE, DEMO, [...pair], mismatchFetch), {
    code: 'CARD_INVALID', message: /signature does not verify/,
  })
})

test('wrong-chain and stale recipient cards cannot produce an envelope', async () => {
  const wrongChain = { ...pair[0], card: { ...pair[0].card, chainId: DIANA } }
  const stale = { ...pair[0], card: { ...pair[0].card, mlkemKeySha3: 'c'.repeat(64) } }
  for (const recipient of [wrongChain, stale]) {
    await assert.rejects(() => sealDuet(SAMPLE, DEMO, [recipient, pair[1]], demoFetch), { code: 'CARD_INVALID' })
  }
})

test('ciphertext and authenticated delivery metadata are tamper-evident', async () => {
  const [packet] = await sample()
  const bytes = envelopeFromText(packet.envelope)
  bytes[bytes.length - 1] ^= 1
  await assert.rejects(() => openPart({ ...packet, envelope: envelopeToText(bytes) }, demoKeys(0)), {
    code: 'DECRYPTION_FAILED',
  })
  await assert.rejects(() => openPart({ ...packet, voice: 1 }, demoKeys(0)), { code: 'DECRYPTION_FAILED' })
})

test('a reveal needs the right duet, voice and committed notes', async () => {
  const [a, b] = await sample()
  const part = await openPart(b, demoKeys(1))
  assert.deepEqual(await checkReveal(a, JSON.stringify(part), 1), part)
  await assert.rejects(() => checkReveal(a, JSON.stringify(part), 0), /belong/)
  await assert.rejects(() => checkReveal(a, JSON.stringify({ ...part, id: 'a'.repeat(36) }), 1), /belong/)
  const notes = [60, ...part.notes.slice(1)]
  await assert.rejects(() => checkReveal(a, JSON.stringify({ ...part, notes }), 1), /commitment/)
})

test('a Diana anchor must commit the exact bytes in the right voice slot and succeed', async () => {
  const pair = await sample()
  const bytes = pair.map(d => new TextEncoder().encode(formatDelivery(d)))
  const digests = await Promise.all(bytes.map(hashBytes))
  const hash = 'AB'.repeat(32)
  const sender = musicians[0].address
  const response = {
    tx_response: { code: 0, height: '42', txhash: hash },
    tx: { body: {
      memo: ANCHOR_PREFIX + digests.join(':'),
      messages: [{ '@type': BANK_SEND, from_address: sender, to_address: sender, amount: [{ denom: 'uqor', amount: '1' }] }],
      extension_options: [{ '@type': '/qorechain.pqc.v1.PQCHybridSignature' }],
    } },
  }
  const request = async (url: RequestInfo | URL) => {
    assert.equal(url, `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${hash}`)
    return Response.json(response)
  }
  assert.deepEqual(await verifyAnchor(hash.toLowerCase(), bytes[0], 0, request), { hash, height: '42', sender })
  await assert.rejects(() => verifyAnchor(hash, bytes[0], 1, request), /exact bytes/)
  response.tx.body.extension_options = []
  await assert.rejects(() => verifyAnchor(hash, bytes[0], 0, request), /hybrid/)
  response.tx_response.code = 1
  await assert.rejects(() => verifyAnchor(hash, bytes[0], 0, request), /successful/)
})

test('documented public phrase derives three distinct native addresses and QoreSeal KEM keys offline', () => {
  const mnemonic = 'abandon '.repeat(11) + 'about'
  const addresses = new Set<string>()
  const keys = new Set<string>()
  for (const index of [0, 1, 2]) {
    const classical = deriveClassicalKey({ mnemonic, index })
    const address = addressFromPublicKey(classical.publicKey, 'secp256k1').bech32
    const sealKeys = deriveSealKeys({ mnemonic, index })
    const pq = deriveCanonicalPqKey({ mnemonic, address })
    addresses.add(address)
    keys.add(Buffer.from(sealKeys.mlkemPublicKey).toString('hex'))
    const card = signRecipientCard({ chainId: DIANA, address, keys: sealKeys, classicalKey: classical, pqKey: pq })
    assert.equal(card.address, address)
    if (index === 0) {
      // Verify the install's protobuf and QoreSign interop with a local sign/verify only.
      const bodyBytes = TxBody.encode(TxBody.fromPartial({
        memo: ANCHOR_PREFIX + 'a'.repeat(64) + ':' + 'b'.repeat(64),
        messages: [{ typeUrl: BANK_SEND, value: MsgSend.encode({
          fromAddress: address, toAddress: address, amount: [{ denom: 'uqor', amount: '1' }],
        }).finish() }],
      })).finish()
      const authInfoBytes = makeAuthInfoBytes(
        [{ pubkey: encodePubkey(encodeSecp256k1Pubkey(classical.publicKey)), sequence: 0 }],
        [{ denom: 'uqor', amount: '40000' }], 400000, undefined, undefined, 1,
      )
      const signed = signHybrid({ chainId: DIANA, accountNumber: 0, bodyBytes, authInfoBytes, classicalKey: classical, pqKey: pq })
      const result = verifyHybridTx({
        txBytes: signed.txBytes, chainId: DIANA, accountNumber: 0,
        classicalPublicKey: classical.publicKey, pqPublicKey: pq.publicKey,
      })
      assert.equal(result.valid, true)
    }
  }
  assert.equal(addresses.size, 3)
  assert.equal(keys.size, 3)
})
