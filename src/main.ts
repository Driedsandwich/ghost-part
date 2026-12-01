import '@fontsource-variable/dm-sans'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './style.css'
import { deriveSealKeys, type SealKeyPair } from '@qorechain/qoreseal'
import { addressFromPublicKey, deriveClassicalKey } from '@qorechain/qoresign'
import { playAudio, stopAudio } from './audio.ts'
import { verifyAnchor, DEMO, DIANA, type Anchor } from './network.ts'
import {
  VOICES, PITCHES, SAMPLE, checkRecipient, checkReveal, formatDelivery,
  normalizeAddress, noteName, openPart, readCard, readDelivery, sealDuet,
  type Delivery, type Draft, type Part, type Recipient, type Voice,
} from './score.ts'
import { demoFetch, demoKeys, emptyAddress, mismatchFetch, musicians } from './demo.ts'

type View = 'composer' | 'musician' | 'door'
const voices = [0, 1] as const
const app = document.querySelector<HTMLDivElement>('#app')!
const localUnlock = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
let view: View = 'composer'
let live = false
let draft: Draft = structuredClone(SAMPLE)
let recipients: [Recipient, Recipient] = [{ address: '' }, { address: '' }]
let deliveries: [Delivery, Delivery] | undefined
let own: [Part?, Part?] = []
let revealed: [Part?, Part?] = []
let voice: Voice = 0
let liveDelivery: Delivery | undefined
let anchor: Anchor | undefined
let error = ''
let busy = false
let playing = ''
let door: [string?, string?] = []

const escape = (str: string) => str.replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
const pitchY = (pitch: number) => pitch ? 34 - (pitch - 60) * 1.25 : 36
const short = (str: string) => `${str.slice(0, 10)}…${str.slice(-6)}`
const noteButton = (label: string, action: string, cls = 'secondary', disabled = false) =>
  `<button class="${cls}" data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`
const player = (label: string, action: string, cls = 'secondary') =>
  noteButton(playing === action ? '■ Stop playback' : `▶ ${label}`, action, cls)
const inputFile = (name: string, label: string) =>
  `<label class="field">${label}<input type="file" name="${name}" accept=".json,application/json"></label>`

function staff(lane: number[], editable?: Voice) {
  return `<div class="staff">
    <div class="staff-lines" aria-hidden="true"></div>
    <div class="beats">${lane.map((pitch, i) => {
      const y = pitchY(pitch)
      const glyph = `<span class="glyph${pitch ? '' : ' rest'}" style="--note-y:${y}px">${pitch ? '' : '—'}</span>`
      return `<div class="beat">${glyph}${editable === undefined
        ? `<span class="pitch">${noteName(pitch)}</span>`
        : `<label class="pitch"><span class="sr-only">${VOICES[editable]} step ${i + 1}</span><select data-note="${editable}:${i}">
            ${PITCHES.map(n => `<option value="${n}" ${n === pitch ? 'selected' : ''}>${noteName(n)}</option>`).join('')}
          </select></label>`}</div>`
    }).join('')}</div>
  </div>`
}

function ghostStaff(color: string, contour: number[]) {
  return `<div class="ghost-staff ${color}">
    ${contour.map((step, i) => `<i style="--x:${9 + i * 12}%;--y:${step}%;--fade:${0.38 + i * 0.08}"></i>`).join('')}
  </div>`
}

function hero() {
  const copy = {
    composer: ['A DUET IN CONFIDENCE', 'Ghost <em>Part.</em>',
      'Write two melodies. Seal each to its musician. Hear them together when both are revealed.'],
    musician: ['THE PERFORMER’S STAND', 'The <em>parts.</em>',
      'Open your private part, listen on your own, then decide when to reveal it.'],
    door: ['RECIPIENT VERIFICATION', 'Wrong <em>door.</em>',
      'See what happens when a recipient has no registered key or presents a card with the wrong signature.'],
  }[view]
  return `<section class="hero">
    <div class="hero-copy"><p class="eyebrow"><span class="diamond"></span>${copy[0]}</p>
      <h1>${copy[1]}</h1><p class="intro">${copy[2]}</p>
    </div>
    <div class="ghost-art" aria-hidden="true"><div class="halo"></div>
      ${ghostStaff('lavender', [66, 48, 37, 46, 25, 37, 46])}
      ${ghostStaff('mint', [67, 81, 57, 65, 44, 48, 34])}
      <span class="spark spark-one">✦</span><span class="spark spark-two">✧</span>
      <span class="dust dust-one"></span><span class="dust dust-two"></span>
    </div>
  </section>`
}

function alertBox() {
  return error ? `<p class="alert" role="alert">${escape(error)}</p>` : ''
}

function composer() {
  const parts = voices.map(lane => `<div class="lane ${lane ? 'mint' : 'lavender'}">
    <div class="lane-caption">
      <span class="voice-mark">${lane ? 'II' : 'I'}</span>
      <div><h3>${VOICES[lane]}</h3><span class="subtle">${lane ? 'Lower register' : 'Upper register'}</span></div>
    </div>
    ${staff(draft.notes[lane], lane)}
  </div>`).join('')
  const settings = live ? `<div class="recipient-fields">
      ${voices.map(lane => `<div><label class="field">${VOICES[lane]} address
        <input data-recipient="${lane}" value="${escape(recipients[lane].address)}" placeholder="qor1…" spellcheck="false"></label>
        ${inputFile(`card-${lane}`, recipients[lane].card ? 'Recipient card loaded ✓' : 'Signed recipient card')}
      </div>`).join('')}
    </div>` : `<div class="recipient-list">${voices.map(lane =>
      `<div class="recipient-line"><span class="status-dot ${lane ? 'mint' : 'lavender'}"></span><div><strong>${VOICES[lane]}</strong>
      <code title="${musicians[lane].address}">${short(musicians[lane].address)}</code></div><span class="mini-check">✓</span></div>`).join('')}</div>`
  const next = deliveries ? (live
    ? `<p class="subtle">Download both files and anchor them together with <code>scripts/publish-score.mjs</code>. Share each file and the transaction hash with its musician.</p>
       <div class="inline-actions">${noteButton('↓ Voice I', 'download:0')}${noteButton('↓ Voice II', 'download:1')}</div>`
    : `<p class="seal-success" role="status"><span>✓</span> Both parts sealed separately.</p>
       ${noteButton('Open musician view ↗', 'visit-musician')}`) : ''
  return `<div class="workspace composer-layout">
    <section class="panel score-panel" aria-labelledby="score-title">
      <div class="panel-heading"><div><p class="eyebrow">COMPOSER</p><h2 id="score-title">Write the score</h2></div>
        <div class="preview-actions" aria-label="Preview one voice">
          ${player('Preview I', 'preview:0')}${player('Preview II', 'preview:1')}
        </div></div>
      <div class="score-meta">
        <label class="field title-field">Score title<input name="title" maxlength="72" value="${escape(draft.title)}"></label>
        <label class="field tempo-field">Tempo <span class="tempo-unit">BPM</span><input name="tempo" type="number" min="50" max="160" value="${draft.bpm}"></label>
      </div>
      <div class="lanes">${parts}</div>
    </section>
    <aside class="panel dispatch" aria-labelledby="dispatch-title">
      <p class="eyebrow">DELIVERY</p><h2 id="dispatch-title">Seal the parts</h2>
      <p class="subtle">${live ? 'Add each musician’s Diana address and signed QoreSeal card.' : 'Each musician receives a separate envelope.'}</p>
      ${settings}
      ${noteButton(busy ? 'Checking recipient keys…' : 'Seal both parts <span>↗</span>', 'seal', 'primary wide', busy)}
      ${alertBox()}${next}
      <div class="crypto-tag"><span>◆</span> ML-KEM-1024 <b>·</b> ML-DSA-87 binding</div>
    </aside></div>`
}

function performer() {
  const packet = live ? liveDelivery : deliveries?.[voice]
  const part = own[voice]
  const myReveal = revealed[voice]
  const other: Voice = voice === 0 ? 1 : 0
  const ready = Boolean(revealed[0] && revealed[1])
  const chooser = live ? `<form id="unlock-form" class="import-form" autocomplete="off">
    ${inputFile('delivery', 'Encrypted part file')}
    <label class="field">Diana transaction hash<input name="hash" required autocomplete="off" spellcheck="false" maxlength="64" placeholder="64 hex characters"></label>
    ${localUnlock ? `<label class="field">Your testnet mnemonic<input name="phrase" type="password" autocomplete="off" spellcheck="false" required placeholder="Used locally for this unlock"></label>
      <button class="primary" ${busy ? 'disabled' : ''}>${busy ? 'Checking Diana…' : 'Verify and decrypt ↗'}</button>`
      : '<p class="subtle">Open a local build at localhost to enter your testnet mnemonic and unlock the part.</p>'}
  </form>` : `<div class="switch voice-switch" aria-label="Choose musician">${voices.map(i =>
    `<button data-action="voice:${i}" aria-pressed="${i === voice}">${VOICES[i]}</button>`).join('')}</div>`
  const current = part ? `<div class="library">
    <p class="eyebrow">${VOICES[voice]} <span class="middot">·</span> ${part.bpm} BPM</p>
    <h3>${escape(part.title)}</h3>
    ${staff(part.notes)}
    <div class="inline-actions">
      ${player('Play my part', 'solo')}
      ${noteButton(myReveal ? (live ? '↓ Download reveal' : '✓ Part revealed') : 'Reveal my part ↗',
          'reveal', 'primary', Boolean(myReveal && !live))}
    </div>
    ${anchor ? `<p class="subtle proof">Diana block ${anchor.height} · <code title="${anchor.hash}">${short(anchor.hash)}</code><br>
      Anchored by <code>${anchor.sender}</code></p>` : ''}
    </div>` : `<div class="locked-part">
      <span class="voice-mark">${voice ? 'II' : 'I'}</span>
      <div><strong>${packet ? 'Encrypted part received' : 'Waiting for a part'}</strong>
        <p class="subtle">${packet ? 'Decrypt the envelope to see your notes.' : live ? 'Load the file and transaction hash from your composer.' : 'Seal the score from the composer view.'}</p>
      </div>
    </div>${!live && packet ? noteButton('Decrypt my part ↗', 'decrypt-demo', 'primary', busy) : ''}
    ${!live && !packet ? noteButton('Back to composer ↗', 'nav:composer') : ''}`
  return `<div class="workspace musician-layout">
    <section class="panel score-panel ${voice ? 'mint' : 'lavender'}">
      <div class="panel-heading"><div><p class="eyebrow">MUSICIAN</p><h2>Your part</h2></div>${live ? '' : chooser}</div>
      ${live ? chooser : ''}${current}${alertBox()}
    </section>
    <aside class="panel dispatch">
      <p class="eyebrow">TOGETHER</p><h2>${ready ? 'Duet ready' : 'The full duet'}</h2>
      <p class="subtle">${ready ? 'Both parts match the composer’s commitments.' : 'The full score becomes playable when both musicians reveal.'}</p>
      <div class="recipient-list">${voices.map(i =>
        `<div class="recipient-line"><span class="status-dot ${i ? 'mint' : 'lavender'} ${revealed[i] ? '' : 'muted'}"></span>
        <div><strong>${VOICES[i]}</strong><span class="subtle">${revealed[i] ? 'Revealed' : 'Awaiting reveal'}</span></div>
        <span class="mini-check">${revealed[i] ? '✓' : '–'}</span></div>`).join('')}</div>
      ${live && part && !revealed[other] ? inputFile('reveal', 'Import the other musician’s reveal') : ''}
      ${ready ? player('Play full duet', 'duet', 'primary wide') : noteButton('Play full duet', 'duet', 'primary wide', true)}
    </aside>
  </div>`
}

function wrongDoor() {
  const title = ['No key registered', 'ML-DSA signature mismatch']
  const blurb = ['The fixture address has no entry in the ML-KEM registry.',
    'The fixture keeps the valid ML-KEM key and substitutes a different ML-DSA-87 key in the account lookup.']
  return `<div class="workspace door-layout">${voices.map(i => `
    <section class="panel door-panel">
      <span class="door-icon" aria-hidden="true">×</span>
      <p class="eyebrow">REGISTRY FIXTURE</p><h2>${title[i]}</h2>
      <p class="subtle">${blurb[i]}</p>
      ${noteButton(i ? 'Check ML-DSA binding' : 'Check unregistered address', `probe:${i}`, 'secondary', busy)}
      ${door[i] ? `<div class="refusal" role="status"><strong>${door[i]?.startsWith('Refused') ? '⨯ Encryption refused' : 'Unexpected result'}</strong><br>${escape(door[i]!)}</div>` : ''}
    </section>`).join('')}</div>`
}

function render() {
  app.innerHTML = `
    <header class="topbar"><div class="top-inner">
      <button class="brand" data-action="nav:composer" aria-label="Ghost Part home"><i><span></span></i>GHOST PART</button>
      <nav aria-label="Stage views">${([['composer', 'Composer'], ['musician', 'Musician'], ['door', 'Wrong door']] as const).map(
        ([id, title]) => `<button data-action="nav:${id}" aria-current="${view === id ? 'page' : 'false'}">${title}</button>`,
      ).join('')}</nav>
      <div class="switch mode-switch" aria-label="Registry mode">
        <button data-action="mode:demo" aria-pressed="${!live}" ${busy ? 'disabled' : ''}>Offline demo</button>
        <button data-action="mode:live" aria-pressed="${live}" ${busy ? 'disabled' : ''}>Diana testnet</button>
      </div>
    </div></header>
    <main>${hero()}${view === 'composer' ? composer() : view === 'musician' ? performer() : wrongDoor()}
    <footer><span>Ghost Part <b>·</b> Build Before Q-Day</span><span><i></i> ${view === 'door' ? 'Offline registry fixtures' : live ? 'qorechain-diana' : 'Offline demo · no chain writes'}</span></footer>
    </main>`
}

function clearPerformance() {
  deliveries = undefined
  own = []
  revealed = []
  liveDelivery = undefined
  anchor = undefined
  voice = 0
}

function saveFile(name: string, raw: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function explain(err: unknown) {
  const code = (err as { code?: string })?.code
  if (code === 'NOT_A_RECIPIENT') return 'This key cannot open the envelope for the other musician.'
  if (code === 'DECRYPTION_FAILED') return 'QoreSeal could not authenticate the encrypted part.'
  if (code === 'INVALID_MNEMONIC') return 'Enter a valid English testnet mnemonic with single spaces.'
  if (code === 'CARD_INVALID') return `ML-DSA-87 binding refused. ${(err as Error).message}`
  if (code === 'KEM_KEY_NOT_REGISTERED') return 'That address has no registered ML-KEM-1024 key.'
  return err instanceof Error ? err.message : 'The operation failed.'
}

async function task(run: () => Promise<void>) {
  if (busy) return
  stopAudio()
  error = ''
  busy = true
  render()
  try {
    await run()
  } catch (err) {
    error = explain(err)
  } finally {
    busy = false
    render()
  }
}

async function play(action: string) {
  if (playing === action) {
    stopAudio()
    return
  }
  const part = own[voice]
  let bpm = draft.bpm
  let lanes = voices.map(i => ({ voice: i, notes: draft.notes[i] }))
  if (action === 'solo' && part) {
    bpm = part.bpm
    lanes = [{ voice, notes: part.notes }]
  } else if (action === 'duet' && revealed[0] && revealed[1]) {
    bpm = revealed[0].bpm
    lanes = voices.map(i => ({ voice: i, notes: revealed[i]!.notes }))
  } else if (action === 'preview:0' || action === 'preview:1') {
    const previewVoice: Voice = action === 'preview:0' ? 0 : 1
    lanes = [{ voice: previewVoice, notes: draft.notes[previewVoice] }]
    if (!Number.isInteger(bpm) || bpm < 50 || bpm > 160) {
      error = 'Tempo must be 50–160 BPM.'
      render()
      return
    }
  } else {
    return
  }

  try {
    error = ''
    const started = await playAudio(bpm, lanes, () => {
      playing = ''
      render()
    })
    if (started) {
      playing = action
      render()
    }
  } catch {
    error = 'The browser could not start audio playback.'
    render()
  }
}

app.addEventListener('input', event => {
  const input = event.target as HTMLInputElement
  if (input.name === 'title') draft.title = input.value
  if (input.name === 'tempo') draft.bpm = input.valueAsNumber
  if (input.dataset.recipient !== undefined) recipients[Number(input.dataset.recipient) as Voice].address = input.value
})

async function fileText(file: File | undefined) {
  if (!file || file.size > 16_384) throw new Error('Choose a JSON file under 16 KB.')
  return file.text()
}

app.addEventListener('change', event => {
  const input = event.target as HTMLInputElement | HTMLSelectElement
  if (input.dataset.note) {
    const [lane, step] = input.dataset.note.split(':').map(Number)
    const newPitch = Number(input.value)
    draft.notes[lane][step] = newPitch
    const glyph = input.closest('.beat')!.querySelector<HTMLElement>('.glyph')!
    glyph.classList.toggle('rest', !newPitch)
    glyph.textContent = newPitch ? '' : '—'
    glyph.style.setProperty('--note-y', `${pitchY(newPitch)}px`)
  }
  if (!(input instanceof HTMLInputElement)) return
  if (input.name.startsWith('card-') && input.files?.[0]) {
    const file = input.files[0]
    const i = Number(input.name.at(-1)) as Voice
    void task(async () => {
      recipients[i].card = undefined
      const card = readCard(await fileText(file))
      recipients[i].address ||= normalizeAddress(card.address)
      recipients[i].card = card
    })
  }
  if (input.name === 'reveal' && liveDelivery && input.files?.[0]) {
    const file = input.files[0]
    const delivery = liveDelivery
    const other: Voice = voice ? 0 : 1
    void task(async () => {
      const part = await checkReveal(delivery, await fileText(file), other)
      if (part.title !== own[voice]?.title || part.bpm !== own[voice]?.bpm) {
        throw new Error('The two voices have different titles or tempos.')
      }
      revealed[other] = part
    })
  }
})

app.addEventListener('submit', event => {
  const form = event.target as HTMLFormElement
  if (form.id !== 'unlock-form') return
  event.preventDefault()
  if (!live || !localUnlock || busy) return
  const file = form.querySelector<HTMLInputElement>('[name=delivery]')?.files?.[0]
  const phrase = form.querySelector<HTMLInputElement>('[name=phrase]')!
  let mnemonic = phrase.value
  phrase.value = ''
  const hash = form.querySelector<HTMLInputElement>('[name=hash]')!.value

  void task(async () => {
    let keys: SealKeyPair | undefined
    try {
      if (!file || file.size > 16_384) throw new Error('Choose an encrypted part file under 16 KB.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const delivery = readDelivery(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      if (delivery.chain !== DIANA) throw new Error('Switch to Offline demo for demo parts.')
      const result = await verifyAnchor(hash, bytes, delivery.voice)
      const index = delivery.voice + 1
      const classical = deriveClassicalKey({ mnemonic, index })
      try {
        const address = addressFromPublicKey(classical.publicKey, 'secp256k1').bech32
        if (address !== delivery.recipient) throw new Error('This mnemonic and voice index do not control the recipient address.')
      } finally {
        classical.privateKey.fill(0)
      }
      keys = deriveSealKeys({ mnemonic, index })
      mnemonic = ''
      const part = await openPart(delivery, keys)
      clearPerformance()
      liveDelivery = delivery
      anchor = result
      voice = delivery.voice
      own[voice] = part
    } finally {
      mnemonic = ''
      keys?.seed.fill(0)
      keys?.mlkemSecretKey.fill(0)
      keys?.x25519SecretKey.fill(0)
    }
  })
})

app.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!button || busy) return
  const [action, arg] = button.dataset.action!.split(':')
  switch (action) {
    case 'nav':
      stopAudio()
      view = arg as View
      error = ''
      render()
      break
    case 'mode':
      if (live === (arg === 'live')) break
      stopAudio()
      live = arg === 'live'
      draft = live ? { title: '', bpm: 88, notes: SAMPLE.notes.map(lane => lane.map(() => 0)) as Draft['notes'] } : structuredClone(SAMPLE)
      clearPerformance()
      error = ''
      render()
      break
    case 'preview':
      void play(`preview:${arg}`)
      break
    case 'solo': case 'duet':
      void play(action)
      break
    case 'seal': {
      const score = structuredClone(draft)
      const entries = live ? structuredClone(recipients) : [musicians[0], musicians[1]] as [Recipient, Recipient]
      void task(async () => {
        const next = await sealDuet(score, live ? DIANA : DEMO, entries, live ? undefined : demoFetch)
        clearPerformance()
        deliveries = next
      })
      break
    }
    case 'download': {
      const d = deliveries?.[Number(arg) as Voice]
      if (d) saveFile(`voice-${d.voice + 1}.ghostpart.json`, formatDelivery(d))
      break
    }
    case 'visit-musician':
      view = 'musician'
      error = ''
      render()
      break
    case 'voice':
      stopAudio()
      voice = Number(arg) as Voice
      error = ''
      render()
      break
    case 'decrypt-demo': {
      const delivery = deliveries?.[voice]
      if (!live && delivery) void task(async () => { own[voice] = await openPart(delivery, demoKeys(voice)) })
      break
    }
    case 'reveal': {
      const part = own[voice]
      if (part) {
        revealed[voice] = part
        if (live) saveFile(`voice-${voice + 1}.reveal.json`, JSON.stringify(part, null, 2) + '\n')
        render()
      }
      break
    }
    case 'probe': {
      const i = Number(arg) as Voice
      void task(async () => {
        try {
          await checkRecipient(DEMO, i ? musicians[0] : { address: emptyAddress }, i ? mismatchFetch : demoFetch)
          door[i] = 'The fixture passed verification unexpectedly.'
        } catch (err) {
          const code = (err as { code?: string })?.code
          door[i] = code === (i ? 'CARD_INVALID' : 'KEM_KEY_NOT_REGISTERED')
            ? `Refused · ${explain(err)}` : `Fixture check failed · ${explain(err)}`
        }
      })
      break
    }
  }
})

render()
