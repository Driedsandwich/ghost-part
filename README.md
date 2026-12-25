# Ghost Part

Ghost Part is an eight-beat duet for two musicians. The composer seals each voice in its own QoreSeal envelope. A musician opens their envelope in the browser, plays their own part and chooses when to reveal it. The duet button unlocks after both reveals. The QoreSeal construction is pre-1.0 and awaiting external review.

![Ghost Part cover](media/cover.png)

**Build Before Q-Day · Encrypted Apps · QoreChain Diana**

> ML-KEM-1024 encryption, registered recipient keys, ML-DSA key binding, client-side encryption and decryption.

[Encrypted Apps requirements](https://build.qorechain.io/prizes#encrypted-apps)

## Try the offline demo

Use Node.js 22.18 or later.

```sh
npm ci
npm run dev
```

Open the loopback URL Vite prints. Edit the two rows of note selectors or keep the included score. Preview each voice on its own, then choose **Seal both parts**. In **Musician**, unlock Voice I and play it. Reveal your part, switch to Voice II and repeat. The full duet is enabled after the second reveal. In **Wrong door**, run both checks to see why an unregistered key and an ML-DSA signature mismatch each block encryption.

The demo uses deterministic, public fixtures on the local `ghost-part-local` namespace. The registry responses are simulated, and QoreSeal encryption, card signature verification and decryption run in the browser. Demo envelopes are intended for public sample scores.

## Run the Diana flow

### 1. Set up three funded testnet accounts

Use a fresh testnet-only mnemonic from your own custody. Run the setup scripts from this directory. Enter the phrase through a hidden shell prompt and supply it through the environment.

```bash
printf 'Fresh Diana testnet mnemonic: '; read -rs QORECHAIN_MNEMONIC
printf '\n'
export QORECHAIN_MNEMONIC
node scripts/setup-accounts.mjs --addresses
```

Fund each printed `qor1` address on Diana. The default script assigns index 0 to the composer and indexes 1 and 2 to Voice I and Voice II. It enrolls each account's address-bound ML-DSA-87 key, then registers its ML-KEM-1024 key using a hybrid-signed `MsgRegisterKEMKey`. It prints committed hashes and exports public signed cards in `cards/`. Existing matching keys are reused. [Diana testnet and faucet](https://docs.qorechain.io/getting-started/connecting-to-testnet/)

```sh
node scripts/setup-accounts.mjs
```

Use the shared-mnemonic setup for a single operator demonstrating all three roles. For separate musicians, each participant runs setup with their own phrase and the relevant index using `--only 0`, `--only 1` or `--only 2`. They share their public card and address with the composer and keep their mnemonic private. The address preview accepts `--addresses --only 1` and the other indexes.

### 2. Compose, seal and anchor

On **Composer**, switch to **Diana testnet**. Load the Voice I and Voice II cards and confirm the resulting addresses. Enter a title and use the note selectors to add sounding notes to both parts. Choose **Seal both parts**, then download the two files. Keep their exact bytes for anchoring and sharing.

```sh
node scripts/publish-score.mjs /path/to/voice-1.ghostpart.json /path/to/voice-2.ghostpart.json
unset QORECHAIN_MNEMONIC
```

The composer’s index-0 account sends a hybrid-signed 1 uqor self-transfer. Its memo is `ghostpart:v1:<SHA-256 of Voice I file>:<SHA-256 of Voice II file>`. Give each musician their own file and the same committed hash. The files can travel through any file-sharing channel. The chain serves as an integrity and authorship reference, with the committed transaction identifying the publishing account. The composer can retry only after checking any hash printed by a timed-out operation to avoid duplicate anchor fees.

### 3. Open and reveal

Each musician opens their own trusted loopback build using `npm run build` and `npm run preview`, selects **Diana testnet** and opens **Musician**. They choose their file, enter the committed transaction hash and unlock with their own testnet phrase. Ghost Part checks the Diana receipt, exact file digest and indexed recipient address before opening the part. Compare the displayed **Anchored by** address with the composer’s known `qor1` address.

**Reveal my part** downloads plaintext notes and their commitment opening. Exchange these two reveal files when both performers are ready, then import the other musician’s reveal in each browser. Both verified reveals enable synchronized duet playback.

The hosted Pages build (https://driedsandwich.github.io/ghost-part/) handles offline performances and live composition. Real mnemonic entry is available on the local loopback build. The mnemonic and derived keys are used transiently for unlocking. Keep testnet-only phrases private and enter them only in a copy you trust. [Threat model](docs/THREAT_MODEL.md)

## Build and capture

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The production build is `dist/` and uses relative paths for a GitHub Pages project site. Enable **Settings → Pages → GitHub Actions** when you publish this directory as the repository root. The included workflow builds and deploys from `main`. Playwright captures the four main states and the 1600×900 cover in `media/`. The cover typography and staff art are HTML and CSS. [Cover source](media/cover.html) · [Build verification](docs/VERIFICATION.md)

## Diana evidence

This repository does not include live Diana addresses or transaction hashes. The scripts print them when you run the Diana flow above; the table below lists what each account produces. The offline screenshots and video show the sample experience. [81-second demo video](media/ghost-part-demo.mp4) · [Video script](docs/VIDEO_SCRIPT.md) · [Builder verification FAQ](https://build.qorechain.io/faq)

| Account index | Project role | Diana evidence |
| --- | --- | --- |
| 0 | Composer | Address, ML-DSA enrollment, KEM registration, score anchor |
| 1 | Voice I | Address, ML-DSA enrollment, KEM registration |
| 2 | Voice II | Address, ML-DSA enrollment, KEM registration |

## Credits

- **QoreChain Association.** `@qorechain/qoreseal` for registered recipient cards and encrypted envelopes, `@qorechain/pqc` for standardized PQC primitives and demo signatures, and `@qorechain/qoresign` for account derivation, ML-DSA enrollment and hybrid transaction signing. The scripts start from the official QoreSeal **register-and-encrypt** example and follow the official QoreSign **register-and-send** example for enrollment and transaction signing. [QoreSeal example](https://github.com/qorechain/qoreseal/tree/main/examples/register-and-encrypt) · [QoreSign example](https://github.com/qorechain/qoresign/tree/main/examples/register-and-send) · [Kits](https://build.qorechain.io/kits)
- **CosmJS** `@cosmjs/amino`, `@cosmjs/proto-signing` and `cosmjs-types` for native-chain protobuf and signing inputs. The QoreChain packages also use the noble and scure libraries, with exact transitive versions in the lockfile. [CosmJS](https://github.com/cosmos/cosmjs) · [Generated Cosmos types](https://github.com/confio/cosmjs-types) · [Dependency lockfile](package-lock.json)
- **Vite**, **TypeScript**, **Node.js** and **Playwright** for the static app, type checks, offline tests and browser capture. **GitHub Actions** builds and publishes the Pages artifact. The interface is a custom HTML and CSS implementation. [Vite](https://vite.dev/) · [TypeScript](https://www.typescriptlang.org/) · [Node.js](https://nodejs.org/) · [Playwright](https://playwright.dev/) · [GitHub Pages actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- **Instrument Serif** by Instrument and **DM Sans** by Colophon Foundry and collaborators, self-hosted with **Fontsource**. [Instrument Serif](https://fontsource.org/fonts/instrument-serif) · [DM Sans Variable](https://fontsource.org/fonts/dm-sans) · [Fontsource](https://fontsource.org/)
- **Piper** with the Lessac English voice and **FFmpeg** (via imageio-ffmpeg) for offline demo narration and video rendering. The score is an original sample and the performances come from the app’s own Web Audio synthesis. [Piper](https://github.com/OHF-Voice/piper1-gpl) · [Lessac voice model](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD) · [FFmpeg](https://ffmpeg.org/)

Ghost Part is MIT licensed. Adapted upstream example material carries its original Apache-2.0 notices. [LICENSE](LICENSE) · [NOTICE](NOTICE) · [API notes](NOTES.md) · [AI usage](AI_USAGE.md)
