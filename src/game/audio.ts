interface AudioPreferences {
  sound: boolean
  music: boolean
  soundVolume?: number
  musicVolume?: number
}

interface AudioEvent {
  type: string
  kind?: string
  phase?: string
  value?: number
}

interface Tone {
  at: number
  length: number
  from: number
  to?: number
  gain: number
  shape?: OscillatorType
  attack?: number
  detune?: number
}

interface AudioGraph {
  context: AudioContext
  effects: GainNode
  music: GainNode
  pulse: GainNode
  pad: BiquadFilterNode
  shimmer: GainNode
  noise: AudioBuffer
}

const BEAT = 60 / 86
const BEATS_PER_BAR = 4
const QUIET = 0.0001
const EFFECT_LEVEL = 0.72
const MUSIC_LEVEL = 0.47

// Chord tones start on A, with a suspended dominant before the loop closes.
const HARMONY = [
  { bass: 33, pad: [45, 52, 59, 60], melody: [69, 71, 72, 76] },
  { bass: 29, pad: [41, 48, 52, 57], melody: [69, 72, 76, 74] },
  { bass: 36, pad: [48, 55, 59, 64], melody: [67, 71, 76, 79] },
  { bass: 31, pad: [43, 50, 57, 59], melody: [74, 71, 69, 67] },
  { bass: 33, pad: [45, 52, 59, 60], melody: [69, 72, 76, 81] },
  { bass: 29, pad: [41, 48, 55, 57], melody: [76, 72, 69, 67] },
  { bass: 38, pad: [50, 57, 60, 65], melody: [65, 69, 72, 76] },
  { bass: 28, pad: [40, 47, 54, 57], melody: [71, 69, 66, 64] },
]

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const volumeFraction = (percent: number) => Number.isFinite(percent)
  ? Math.min(100, Math.max(0, percent)) / 100
  : 1

export class GameAudio {
  private graph?: AudioGraph
  private timer?: ReturnType<typeof setInterval>
  private previousEvents = new Map<string, number>()
  private nextBeatTime = 0
  private beatIndex = 0
  private sound: boolean
  private music: boolean
  private soundVolume: number
  private musicVolume: number
  private paused = false
  private combat = false

  constructor({
    sound, music, soundVolume = 100, musicVolume = 100,
  }: AudioPreferences = { sound: true, music: true }) {
    this.sound = sound
    this.music = music
    this.soundVolume = volumeFraction(soundVolume)
    this.musicVolume = volumeFraction(musicVolume)
  }

  async unlock(): Promise<boolean> {
    const AudioContextClass = globalThis.AudioContext ??
      (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return false
    try {
      this.graph ??= this.createGraph(new AudioContextClass())
      const { context } = this.graph
      if (context.state !== 'running') await context.resume()
      this.refreshMusic()
      return true
    } catch {
      return false
    }
  }

  setSound(enabled: boolean): void {
    this.sound = enabled
    this.refreshSound()
  }

  setMusic(enabled: boolean): void {
    if (this.music === enabled) return
    this.music = enabled
    this.refreshMusic()
  }

  setSoundVolume(percent: number): void {
    this.soundVolume = volumeFraction(percent)
    this.refreshSound()
  }

  setMusicVolume(percent: number): void {
    this.musicVolume = volumeFraction(percent)
    this.refreshMusic()
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
    this.refreshMusic()
  }

  setCombat(active: boolean): void {
    if (this.combat === active) return
    this.combat = active
    if (this.graph) this.fade(this.graph.pulse.gain, active ? 0.74 : 0.025, 0.42)
  }

  async dispose(): Promise<void> {
    this.stopMusic()
    const context = this.graph?.context
    this.graph = undefined
    this.previousEvents.clear()
    this.beatIndex = 0
    if (context && context.state !== 'closed') await context.close()
  }

  play(event: AudioEvent): void {
    const graph = this.graph
    if (!graph || !this.sound || this.soundVolume === 0 || graph.context.state !== 'running') return
    if (this.paused && event.type !== 'result') return

    const at = graph.context.currentTime + 0.008
    const effect = (tone: Omit<Tone, 'at'>, delay = 0) =>
      this.tone(graph.effects, { at: at + delay, ...tone })
    const texture = (length: number, gain: number, cutoff: number, delay = 0) =>
      this.noise(graph.effects, at + delay, length, gain, cutoff)
    const chord = (pitches: number[], amplitude: number, spacing: number, length = 0.42) =>
      pitches.forEach((pitch, index) => effect({
        from: note(pitch), length, gain: amplitude, shape: 'triangle', attack: 0.014,
      }, index * spacing))

    switch (event.type) {
      case 'shot':
        if (!this.allow(event, at, event.kind === 'vulcan' ? 0.09 : 0.135)) break
        if (event.kind === 'frost') {
          effect({ from: 672, to: 1120, length: 0.19, gain: 0.09, shape: 'sine' })
          effect({ from: 1310, to: 925, length: 0.22, gain: 0.046 }, 0.027)
          texture(0.21, 0.085, 3800)
        } else if (event.kind === 'sunburst') {
          effect({ from: 188, to: 47, length: 0.25, gain: 0.20, shape: 'sawtooth' })
          effect({ from: 82, to: 34, length: 0.44, gain: 0.24, shape: 'sine' }, 0.033)
          texture(0.31, 0.22, 580)
        } else {
          effect({ from: 167, to: 64, length: 0.14, gain: 0.20, shape: 'triangle' })
          texture(0.15, 0.31, 1430)
        }
        break
      case 'hit':
        if (!this.allow(event, at, 0.12)) break
        effect({ from: 141, to: 72, length: 0.09, gain: 0.10, shape: 'sine' })
        texture(0.075, 0.11, 2040)
        break
      case 'death':
        if (!this.allow(event, at, 0.085)) break
        if (event.kind === 'boss') {
          effect({ from: 92, to: 29, length: 1.45, gain: 0.37, shape: 'triangle' })
          texture(0.92, 0.33, 375)
          chord([45, 52, 57, 60], 0.07, 0.10, 0.87)
        } else {
          const weight = event.kind === 'bruiser' ? 1.35 : 1
          effect({ from: 111 / weight, to: 34, length: 0.22 * weight, gain: 0.17 })
          texture(0.16 * weight, 0.17, event.kind === 'wraith' ? 2900 : 430)
        }
        break
      case 'coreHit':
        if (!this.allow(event, at, 0.25)) break
        effect({ from: 123, to: 55, length: 0.42, gain: 0.28, shape: 'sawtooth' })
        effect({ from: 466, to: 311, length: 0.38, gain: 0.14 }, 0.07)
        texture(0.32, 0.25, 760)
        break
      case 'wave':
        if (event.phase === 'boss') {
          effect({ from: 73, to: 46, length: 1.55, gain: 0.25, shape: 'sawtooth', attack: 0.11 })
          chord([45, 48, 54, 57], 0.11, 0.17, 0.76)
        } else {
          effect({ from: 87, length: 1.2, gain: 0.16, shape: 'sine', attack: 0.09 })
          chord([57, 64, 69, 71], 0.11, 0.11, 0.62)
        }
        break
      case 'build':
        texture(0.12, 0.23, 1100)
        effect({ from: 147, to: 58, length: 0.19, gain: 0.16 })
        chord([57, 69], 0.075, 0.052, 0.38)
        break
      case 'upgrade':
        texture(0.17, 0.18, 2550)
        chord([57, 64, 69, 76], 0.095, 0.074, 0.49)
        break
      case 'skill':
        if (event.kind === 'stasis') {
          effect({ from: 1180, to: 230, length: 1.06, gain: 0.19, shape: 'sine', attack: 0.09 })
          effect({ from: 830, to: 114, length: 1.25, gain: 0.12, attack: 0.14 }, 0.08)
          chord([76, 72, 69, 60], 0.075, 0.13, 0.75)
        } else {
          effect({ from: 1160, to: 142, length: 0.30, gain: 0.17, attack: 0.05 })
          effect({ from: 119, to: 30, length: 0.83, gain: 0.35, shape: 'sine' }, 0.18)
          texture(0.65, 0.36, 540, 0.17)
        }
        break
      case 'bossAttack':
        if (!this.allow(event, at, 0.25)) break
        effect({ from: 89, to: 48, length: 0.78, gain: 0.30, shape: 'sawtooth', attack: 0.05 })
        effect({ from: 64, to: 28, length: 0.72, gain: 0.18, shape: 'sine' }, 0.13)
        texture(0.54, 0.25, 520, 0.10)
        break
      case 'result': {
        const victory = (event.phase ?? event.kind) === 'victory'
        chord(victory ? [45, 52, 57, 64, 69] : [57, 55, 52, 48, 45], 0.13, 0.19, 1.24)
        effect({ from: note(victory ? 33 : 41), length: 1.7, gain: 0.21, shape: 'sine', attack: 0.12 })
        break
      }
    }
  }

  private allow(event: AudioEvent, at: number, interval: number): boolean {
    const key = event.type + ':' + (event.kind ?? '')
    const previousTime = this.previousEvents.get(key) ?? -Infinity
    if (at - previousTime < interval) return false
    this.previousEvents.set(key, at)
    return true
  }

  private createGraph(context: AudioContext): AudioGraph {
    const effects = context.createGain()
    const music = context.createGain()
    const pulse = context.createGain()
    const pad = context.createBiquadFilter()
    const shimmer = context.createGain()
    const compressor = context.createDynamicsCompressor()
    const room = context.createConvolver()

    effects.gain.value = this.sound ? EFFECT_LEVEL * this.soundVolume : 0
    music.gain.value = 0
    pulse.gain.value = this.combat ? 0.74 : 0.025
    pad.type = 'lowpass'
    pad.frequency.value = 1240
    pad.Q.value = 0.54
    shimmer.gain.value = 0.29
    compressor.threshold.value = -18
    compressor.knee.value = 18
    compressor.ratio.value = 3.1
    compressor.attack.value = 0.012
    compressor.release.value = 0.24

    room.buffer = this.makeNoise(context, 1.8, 2, 4.6)
    effects.connect(compressor)
    music.connect(compressor)
    pad.connect(music)
    pad.connect(room)
    pulse.connect(music)
    shimmer.connect(music)
    shimmer.connect(room)
    room.connect(music)
    compressor.connect(context.destination)
    return { context, effects, music, pulse, pad, shimmer, noise: this.makeNoise(context, 2.1, 1, 0) }
  }

  private makeNoise(context: AudioContext, seconds: number, channels: number, falloff: number): AudioBuffer {
    const frames = Math.ceil(context.sampleRate * seconds)
    const buffer = context.createBuffer(channels, frames, context.sampleRate)
    let seed = 231854
    for (let channel = 0; channel < channels; channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < frames; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        data[i] = (seed / 2147483648 - 1) * (1 - i / frames) ** falloff
      }
    }
    return buffer
  }

  private tone(output: AudioNode, {
    at, length, from, to, gain, shape = 'triangle', attack = 0.009, detune = 0,
  }: Tone): void {
    const { context } = output
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = shape
    oscillator.detune.value = detune
    oscillator.frequency.setValueAtTime(from, at)
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, at + length * 0.8)
    envelope.gain.setValueAtTime(QUIET, at)
    envelope.gain.exponentialRampToValueAtTime(gain, at + attack)
    envelope.gain.exponentialRampToValueAtTime(QUIET, at + length)
    oscillator.connect(envelope)
    envelope.connect(output)
    oscillator.start(at)
    oscillator.stop(at + length + 0.01)
    oscillator.onended = () => {
      oscillator.disconnect()
      envelope.disconnect()
    }
  }

  private noise(output: AudioNode, at: number, length: number, gain: number, cutoff: number): void {
    const graph = this.graph
    if (!graph) return
    const { context } = graph
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const envelope = context.createGain()
    source.buffer = graph.noise
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(cutoff, at)
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.39, at + length)
    filter.Q.value = 0.78
    envelope.gain.setValueAtTime(QUIET, at)
    envelope.gain.exponentialRampToValueAtTime(gain, at + 0.006)
    envelope.gain.exponentialRampToValueAtTime(QUIET, at + length)
    source.connect(filter)
    filter.connect(envelope)
    envelope.connect(output)
    source.start(at, (at * 0.47) % (graph.noise.duration - length))
    source.stop(at + length + 0.01)
    source.onended = () => {
      source.disconnect()
      filter.disconnect()
      envelope.disconnect()
    }
  }

  private fade(parameter: AudioParam, value: number, constant = 0.045): void {
    if (!this.graph) return
    const now = this.graph.context.currentTime
    parameter.cancelScheduledValues(now)
    parameter.setTargetAtTime(value, now, constant)
  }

  private refreshSound(): void {
    if (this.graph) this.fade(this.graph.effects.gain, this.sound ? EFFECT_LEVEL * this.soundVolume : 0)
  }

  private refreshMusic(): void {
    const graph = this.graph
    if (!graph || graph.context.state !== 'running') return
    const playing = this.music && !this.paused && this.musicVolume > 0
    this.fade(graph.music.gain, playing ? MUSIC_LEVEL * this.musicVolume : 0, 0.16)
    if (!playing) {
      this.stopMusic()
    } else if (this.timer === undefined) {
      this.nextBeatTime = graph.context.currentTime + 0.045
      this.scheduleMusic()
      this.timer = setInterval(() => this.scheduleMusic(), 90)
    }
  }

  private stopMusic(): void {
    if (this.timer === undefined) return
    clearInterval(this.timer)
    this.timer = undefined
  }

  private scheduleMusic(): void {
    const graph = this.graph
    if (!graph || graph.context.state !== 'running') return
    const now = graph.context.currentTime
    if (this.nextBeatTime < now) {
      const skipped = Math.ceil((now - this.nextBeatTime) / BEAT)
      this.nextBeatTime += skipped * BEAT
      this.beatIndex += skipped
    }
    while (this.nextBeatTime < now + 0.27) {
      this.scheduleBeat(graph, this.nextBeatTime)
      this.nextBeatTime += BEAT
      this.beatIndex++
    }
  }

  private scheduleBeat(graph: AudioGraph, at: number): void {
    const beat = this.beatIndex % BEATS_PER_BAR
    const bar = Math.floor(this.beatIndex / BEATS_PER_BAR) % HARMONY.length
    const chord = HARMONY[bar]

    if (beat === 0) {
      chord.pad.forEach((pitch, index) => {
        this.tone(graph.pad, {
          at: at + 0.021 * index, length: BEAT * 4.85, from: note(pitch), gain: 0.12,
          attack: 0.5 + index * 0.10, detune: index % 2 === 0 ? -5 : 5,
        })
        this.tone(graph.pad, {
          at: at + 0.075 + 0.021 * index, length: BEAT * 4.93, from: note(pitch), gain: 0.045,
          shape: 'sine', attack: 0.72 + index * 0.085, detune: index % 2 === 0 ? 7 : -7,
        })
      })
      this.tone(graph.pad, {
        at, length: BEAT * 3.9, from: note(chord.bass), gain: 0.23, shape: 'sine', attack: 0.31,
      })
    }

    const melodyPitch = chord.melody[beat]
    const leadAt = at + (beat % 2 === 0 ? 0.09 : BEAT * 0.43)
    const leadLength = beat === 3 ? 1.6 : 0.91
    if ((bar + beat) % 4 !== 2) {
      this.tone(graph.shimmer, {
        at: leadAt, length: leadLength, from: note(melodyPitch), gain: 0.26, attack: 0.057,
      })
      this.tone(graph.shimmer, {
        at: leadAt + 0.023, length: leadLength * 0.68, from: note(melodyPitch + 12),
        gain: 0.078, shape: 'sine', attack: 0.073, detune: 9,
      })
    }

    const pulse = beat % 2 === 0
    this.tone(graph.pulse, {
      at, length: pulse ? 0.34 : 0.23, from: pulse ? 117 : 62, to: pulse ? 37 : 40,
      gain: pulse ? 0.31 : 0.14, shape: 'sine', attack: 0.013,
    })
    this.noise(graph.pulse, at + BEAT * 0.51, 0.13, pulse ? 0.06 : 0.105, 2530)
  }
}
