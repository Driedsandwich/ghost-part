# Verification

Commands were run from the project root with Node.js 26.13.0 and npm 11.20.0. Playwright used cached Chromium through `GHOST_CHROMIUM_PATH`; the standard local install is `npx playwright install chromium`.

| Tier | Status | Command | Exit | Short output and evidence |
| --- | --- | --- | --- | --- |
| T1 | Partial | `npm run build` | 0 | TypeScript passed and Vite built `dist/`. |
| T1 | Partial | `npm test` | 0 | 8 passed. Includes offline round trip, wrong recipient, missing KEM registry entry, invalid ML-DSA binding, tampering and anchor checks. |
| T1 | Partial | `npm run test:browser` | 0 | The Diana fixture test passed browser sealing, exact-byte receipt verification, indexed unlocking and two-way reveal import. |
| T1 | Partial | `env -u QORECHAIN_MNEMONIC node scripts/setup-accounts.mjs` and the same check for `scripts/publish-score.mjs` | 1 each | Both stop at `Set QORECHAIN_MNEMONIC to your fresh testnet-only mnemonic before running this script.` Funded Diana registration, anchoring and addresses await the owner. |
| T2 | Done | `npm run test:browser` | 0 | Playwright generated composer, musician, duet, wrong door and cover PNGs, each 1600×900. |
| T2 | Done | `ffmpeg -i media/ghost-part-demo.mp4 -map 0:v:0 -map 0:a:0 -f null -` | 0 | Decoded 1:21 of 1600×900 H.264 video and stereo audio. The MP4 contains an English caption track. |
| T2 | Done | Playwright against `python3 -m http.server 4182 --bind 127.0.0.1` with `dist/` mounted at `/ghost-part/` | 0 | `Nested static /ghost-part/ loads assets and seals both parts.` GitHub Pages workflow and static build are included. |
| T3 | Done | `npm run test:browser` | 0 | 4 tests passed. The composer preview played one voice. The performance test saw seven triangle notes for Voice I, six sine notes for Voice II, and both voice types with the same first onset only after both reveals. |
| T4 | Done | `npm run test:browser` | 0 | Captured the dark stage, two CSS staff treatments, cover and wrong-door refusals for visual inspection. The 375 px browser test checked layout width. |

`npm audit` exited 0 and reported zero known vulnerabilities in the locked dependencies. A read-only query against Diana returned a successful public transaction with the expected hybrid extension. That response was used to confirm the registry transaction’s API shape. Ghost Part's own on-chain evidence and public repository URL become available after owner publication.

## Artifacts

- [Composer](../media/composer.png)
- [Musician](../media/musician.png)
- [Duet](../media/duet.png)
- [Wrong door](../media/wrong-door.png)
- [Cover](../media/cover.png)
- [Narrated demo video](../media/ghost-part-demo.mp4)
- [Video script](VIDEO_SCRIPT.md)
- [Threat model](THREAT_MODEL.md)
- [GitHub Pages workflow](../.github/workflows/pages.yml)
