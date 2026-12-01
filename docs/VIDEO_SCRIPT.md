# Ghost Part video script

**Runtime** 1:21. The walkthrough uses the Offline demo. All three music excerpts come from the app’s Web Audio playback. [Narrated MP4](../media/ghost-part-demo.mp4)

| Time | On screen | English narration |
| --- | --- | --- |
| 0:00–0:08 | Cover with two ghost staves. | “Ghost Part is a post-quantum duet. Two musicians receive one melody each, and the full score waits for their reveal.” |
| 0:08–0:19 | Composer. Edit Voice I’s first note, then select **Seal both parts**. Keep the separate delivery confirmation in frame. | “Write eight beats for each voice. Then seal two separate envelopes in the browser. QoreSeal checks each recipient card against the address’s registered ML-KEM and ML-DSA keys.” |
| 0:19–0:31 | Musician. Open Voice I and show the full-duet button still disabled. Play the upper melody around 0:26. | “Voice one decrypts and plays its own part. The other melody remains sealed, and the full duet is locked.” |
| 0:31–0:45 | Reveal Voice I. Switch to Voice II and decrypt it. Play the lower melody around 0:39. | “Voice one reveals. Voice two then opens its own melody. The full duet still waits for voice two to reveal.” |
| 0:45–0:56 | Reveal Voice II. Show **Duet ready** with both checks, then play the synchronized duet around 0:50. | “Both reveals match the score commitments. Now the two voices can play together.” |
| 0:56–1:09 | Wrong door. Run the missing-key and ML-DSA mismatch checks and hold on both explanations. | “Wrong door. The first address has no registered encryption key. The second has an encryption key, but the card signature fails against the address’s ML-DSA key. Both checks refuse encryption.” |
| 1:09–1:21 | Switch Composer to **Diana testnet**, show the recipient card inputs and return to the cover. | “This run uses offline fixtures. On Diana, an on-chain memo records the SHA-256 hashes of both ciphertext files. The musician checks that receipt before unlocking.” |

For a version with live evidence, use the last scene to show the owner’s successful `MsgRegisterKEMKey` receipts and the composer’s committed anchor. Keep the display on public addresses, the memo digests and the lookup result. The registration prompt and musician unlock form contain private input and should stay outside the recording.
