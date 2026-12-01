import type { Voice } from './score.ts'

let context: AudioContext | undefined
let playing: AudioScheduledSourceNode[] = []
let timer: number | undefined
let reset: (() => void) | undefined
let run = 0

export function stopAudio() {
  run += 1
  if (timer !== undefined) window.clearTimeout(timer)
  timer = undefined
  for (const voice of playing) voice.stop()
  playing = []
  const onEnd = reset
  reset = undefined
  onEnd?.()
}

export async function playAudio(
  bpm: number, lanes: { voice: Voice; notes: number[] }[], onEnd: () => void,
) {
  stopAudio()
  const version = run
  context ??= new AudioContext()
  const audio = context
  await audio.resume()
  if (version !== run) return false
  const beat = 60 / bpm
  const start = audio.currentTime + 0.035
  const duration = beat * 0.78
  const level = lanes.length === 2 ? 0.114 : 0.155

  for (const lane of lanes) {
    lane.notes.forEach((pitch, index) => {
      if (!pitch) return
      const onset = start + index * beat
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.type = lane.voice === 0 ? 'triangle' : 'sine'
      oscillator.frequency.value = 440 * Math.pow(2, (pitch - 69) / 12)
      gain.gain.setValueAtTime(0.0001, onset)
      gain.gain.exponentialRampToValueAtTime(level, onset + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, onset + duration)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.onended = () => {
        oscillator.disconnect()
        gain.disconnect()
        playing = playing.filter(node => node !== oscillator)
      }
      oscillator.start(onset)
      oscillator.stop(onset + duration + 0.01)
      playing.push(oscillator)
    })
  }

  reset = onEnd
  timer = window.setTimeout(stopAudio, (beat * Math.max(...lanes.map(l => l.notes.length)) + 0.06) * 1000)
  return true
}
