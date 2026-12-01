import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { deriveSealKeys, signRecipientCard } from '@qorechain/qoreseal'
import { addressFromPublicKey, deriveCanonicalPqKey, deriveClassicalKey } from '@qorechain/qoresign'
import { ANCHOR_PREFIX, BANK_SEND, DIANA, REST, hashBytes } from '../../src/network.ts'

// Published QoreSign example phrase. Every network request in this offline
// derivation and browser integration test is resolved from fixtures.
const phrase = 'abandon '.repeat(11) + 'about'
const anchorHash = 'CD'.repeat(32)

function fixtureAt(index: number) {
  const classicalKey = deriveClassicalKey({ mnemonic: phrase, index })
  const address = addressFromPublicKey(classicalKey.publicKey, 'secp256k1').bech32
  const pq = deriveCanonicalPqKey({ mnemonic: phrase, address })
  const keys = deriveSealKeys({ mnemonic: phrase, index })
  const card = signRecipientCard({ chainId: DIANA, address, keys, classicalKey, pqKey: pq })
  return {
    address, card,
    mlkem: Buffer.from(keys.mlkemPublicKey).toString('base64'),
    mldsa: Buffer.from(pq.publicKey).toString('base64'),
  }
}

async function downloadFrom(page: Page, label: RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: label }).click(),
  ])
  return readFile((await download.path())!)
}

test('Diana uses registry cards, committed ciphertext slots and separate reveal files with offline fixtures', async ({ page, context, baseURL }) => {
  const [composer, a, b] = [0, 1, 2].map(fixtureAt)
  let memo = ''
  await context.route(`${REST}/**`, async route => {
    const path = new URL(route.request().url()).pathname
    if (path === `/cosmos/tx/v1beta1/txs/${anchorHash}`) {
      return route.fulfill({ json: {
        tx_response: { code: 0, height: '101', txhash: anchorHash },
        tx: { body: { memo, messages: [{
          '@type': BANK_SEND, from_address: composer.address, to_address: composer.address,
          amount: [{ denom: 'uqor', amount: '1' }],
        }], extension_options: [{ '@type': '/qorechain.pqc.v1.PQCHybridSignature' }] } },
      } })
    }
    const identity = [a, b].find(record => path.endsWith('/' + record.address))
    if (identity && path.includes('/kem/')) {
      return route.fulfill({ json: {
        found: true, key: { address: identity.address, algorithm_id: 2, public_key: identity.mlkem, registered_height: '5' },
      } })
    }
    if (identity && path.includes('/account/')) {
      return route.fulfill({ json: { found: true, account: { public_key: identity.mldsa, algorithm_id: 1 } } })
    }
    return route.fulfill({ status: 404 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Diana testnet' }).click()
  await page.getByLabel('Score title').fill('Diana fixture duet')
  await page.getByLabel('Voice I step 1').selectOption('67')
  await page.getByLabel('Voice II step 1').selectOption('48')
  for (const [i, identity] of [a, b].entries()) {
    await page.getByLabel('Signed recipient card').nth(0).setInputFiles({
      name: `voice-${i + 1}.card.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(identity.card)),
    })
    await expect(page.getByLabel('Recipient card loaded')).toHaveCount(i + 1)
  }
  await page.getByRole('button', { name: 'Seal both parts' }).click()
  const files = [await downloadFrom(page, /↓ Voice I$/), await downloadFrom(page, /↓ Voice II$/)]
  memo = ANCHOR_PREFIX + (await Promise.all(files.map(bytes => hashBytes(Uint8Array.from(bytes))))).join(':')

  async function unlock(index: number) {
    const tab = await context.newPage()
    await tab.goto(baseURL!)
    await tab.getByRole('button', { name: 'Diana testnet' }).click()
    await tab.getByRole('button', { name: 'Musician', exact: true }).click()
    await tab.getByLabel('Encrypted part file').setInputFiles({
      name: `voice-${index + 1}.ghostpart.json`, mimeType: 'application/json', buffer: files[index],
    })
    await tab.getByLabel('Diana transaction hash').fill(anchorHash)
    await tab.getByLabel('Your testnet mnemonic').fill(phrase)
    await tab.getByRole('button', { name: 'Verify and decrypt' }).click()
    await expect(tab.getByRole('heading', { name: 'Diana fixture duet' })).toBeVisible()
    await expect(tab.getByText('Diana block 101', { exact: false })).toBeVisible()
    await expect(tab.getByRole('button', { name: 'Play full duet' })).toBeDisabled()
    return tab
  }

  const [voiceA, voiceB] = await Promise.all([unlock(0), unlock(1)])
  await expect(voiceA.getByText('G4', { exact: true })).toBeVisible()
  await expect(voiceB.getByText('C3', { exact: true })).toBeVisible()
  const revealA = await downloadFrom(voiceA, /Reveal my part/)
  const revealB = await downloadFrom(voiceB, /Reveal my part/)
  for (const [tab, buffer] of [[voiceA, revealB], [voiceB, revealA]] as const) {
    await tab.getByLabel('Import the other musician’s reveal').setInputFiles({
      name: 'peer.reveal.json', mimeType: 'application/json', buffer,
    })
    await expect(tab.getByRole('button', { name: 'Play full duet' })).toBeEnabled()
  }
})
