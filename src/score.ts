import {
  envelopeFromText, envelopeToText, open, parseEnvelope, seal,
  type RecipientCard, type SealKeyPair,
} from '@qorechain/qoreseal'
import { resolveRecipient, type FetchLike } from '@qorechain/qoreseal/network'
import { parseAddress } from '@qorechain/qoresign'
import { DEMO, DIANA, REST, digestHex, hashBytes } from './network.ts'

export const VOICES = ['Voice I', 'Voice II'] as const
export const PURPOSE = 'ghost-part:score:v1'
export const PITCHES = [0, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72]
export const STEPS = 8
export const SAMPLE = {
  title: 'Nocturne for Two',
  bpm: 88,
  notes: [[64, 67, 69, 67, 64, 62, 60, 0], [48, 0, 55, 52, 53, 55, 48, 0]] as [number[], number[]],
}
const ID = /^[a-f0-9-]{36}$/
const HASH = /^[a-f0-9]{64}$/
const SALT = /^[a-f0-9]{32}$/
export type Voice = 0 | 1
export type Chain = typeof DIANA | typeof DEMO
export interface Part {
  id: string
  voice: Voice
  title: string
  bpm: number
  notes: number[]
  salt: string
}
export interface Draft {
  title: string
  bpm: number
  notes: [number[], number[]]
}
export interface Recipient {
  address: string
  card?: RecipientCard
}
export interface Delivery {
  v: 1
  chain: Chain
  id: string
  voice: Voice
  recipient: string
  commitments: [string, string]
  envelope: string
}

export function normalizeAddress(value: string): string {
  try {
    return parseAddress(value.trim()).bech32
  } catch {
    throw new Error('Enter a valid QoreChain qor1 or 0x recipient address.')
  }
}

export function validateDraft(draft: Draft): void {
  if (!draft.title.trim() || draft.title.length > 72) throw new Error('Enter a title between 1 and 72 characters.')
  if (!Number.isInteger(draft.bpm) || draft.bpm < 50 || draft.bpm > 160) throw new Error('Tempo must be 50–160 BPM.')
  if (!draft.notes.every(lane => lane.length === STEPS && lane.every(n => PITCHES.includes(n)) && lane.some(Boolean))) {
    throw new Error('Each voice needs eight steps and at least one sounding note.')
  }
}

export async function checkRecipient(chain: Chain, entry: Recipient, fetch?: FetchLike) {
  const address = normalizeAddress(entry.address)
  const request: FetchLike = fetch ?? ((url, init) => globalThis.fetch(url, {
    ...init, cache: 'no-store', signal: AbortSignal.timeout(12_000),
  }))
  return resolveRecipient({ rest: REST, chainId: chain, address, card: entry.card, fetch: request, mode: 'hybrid' })
}

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
const aadFor = (d: Omit<Delivery, 'envelope'>) => encode([d.v, d.chain, d.id, d.voice, d.recipient, d.commitments])
const partBytes = (p: Part) => encode([p.id, p.voice, p.title, p.bpm, p.notes, p.salt])
const voiceList = [0, 1] as const

export async function sealDuet(
  draft: Draft, chain: Chain, entries: [Recipient, Recipient], fetch?: FetchLike,
): Promise<[Delivery, Delivery]> {
  validateDraft(draft)
  const addresses = entries.map(entry => normalizeAddress(entry.address))
  if (addresses[0] === addresses[1]) throw new Error('Each voice needs a different recipient.')
  const resolved = await Promise.all(entries.map(entry => checkRecipient(chain, entry, fetch)))
  const id = crypto.randomUUID()
  const parts = voiceList.map(voice => ({
    id, voice, title: draft.title.trim(), bpm: draft.bpm, notes: [...draft.notes[voice]],
    salt: digestHex(crypto.getRandomValues(new Uint8Array(16))),
  }))
  const commitments: [string, string] = await Promise.all([
    hashBytes(partBytes(parts[0])), hashBytes(partBytes(parts[1])),
  ])

  function makeDelivery(voice: Voice): Delivery {
    const meta: Omit<Delivery, 'envelope'> = { v: 1, chain, id, voice, recipient: addresses[voice], commitments }
    const envelope = seal({
      chainId: chain, purpose: PURPOSE, mode: 'hybrid', recipients: [resolved[voice]],
      plaintext: encode(parts[voice]), aad: aadFor(meta),
    })
    return { ...meta, envelope: envelopeToText(envelope) }
  }

  return [makeDelivery(0), makeDelivery(1)]
}

function inBoundsText(raw: string): unknown {
  if (raw.length > 16_384) throw new Error('This file is too large for a Ghost Part score.')
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
}

export function readDelivery(raw: string): Delivery {
  const d = inBoundsText(raw) as Delivery | null
  if (!d || d.v !== 1 || (d.chain !== DIANA && d.chain !== DEMO) ||
      typeof d.id !== 'string' || !ID.test(d.id) || (d.voice !== 0 && d.voice !== 1) ||
      typeof d.recipient !== 'string' || normalizeAddress(d.recipient) !== d.recipient ||
      !Array.isArray(d.commitments) || d.commitments.length !== 2 ||
      !d.commitments.every(h => typeof h === 'string' && HASH.test(h)) || typeof d.envelope !== 'string') {
    throw new Error('This file has an invalid Ghost Part delivery header.')
  }
  const envelope = parseEnvelope(envelopeFromText(d.envelope))
  if (envelope.mode !== 'hybrid' || envelope.entries.length !== 1) {
    throw new Error('A delivery must contain one hybrid QoreSeal recipient.')
  }
  return d
}

export async function checkReveal(delivery: Delivery, raw: string, voice: Voice): Promise<Part> {
  const p = inBoundsText(raw) as Part | null
  if (!p || p.id !== delivery.id || p.voice !== voice || typeof p.title !== 'string' ||
      typeof p.salt !== 'string' || !SALT.test(p.salt) || !Array.isArray(p.notes)) {
    throw new Error('The reveal does not belong to this voice and duet.')
  }
  validateDraft({ title: p.title, bpm: p.bpm, notes: [p.notes, p.notes] })
  if (await hashBytes(partBytes(p)) !== delivery.commitments[voice]) {
    throw new Error('The revealed notes do not match the composer’s commitment.')
  }
  return p
}

export async function openPart(delivery: Delivery, keys: SealKeyPair): Promise<Part> {
  const text = open({
    chainId: delivery.chain, purpose: PURPOSE, envelope: envelopeFromText(delivery.envelope),
    keys, aad: aadFor(delivery),
  })
  return checkReveal(delivery, new TextDecoder('utf-8', { fatal: true }).decode(text), delivery.voice)
}

export function formatDelivery(d: Delivery): string {
  return JSON.stringify(d, null, 2) + '\n'
}

export function readCard(raw: string): RecipientCard {
  const card = inBoundsText(raw) as RecipientCard | null
  if (!card || card.version !== 1 || typeof card.address !== 'string') {
    throw new Error('Choose a QoreSeal recipient card from setup-accounts.mjs.')
  }
  return card
}

export function noteName(midi: number): string {
  if (!midi) return 'Rest'
  return ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][midi % 12] + (Math.floor(midi / 12) - 1)
}
