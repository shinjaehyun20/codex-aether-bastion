export type QualityMode = 'auto' | 'high' | 'low'
export type QualityTier = 'high' | 'medium' | 'low'
type SampleSource = 'observed' | 'test-input'
export interface QualityDecision {
  sequence: number
  mode: QualityMode
  from: QualityTier
  to: QualityTier
  reason: 'preference' | 'slow-window' | 'stable-windows'
  fps: number
  averageMs: number
  source: SampleSource | 'user'
}

const tiers: readonly QualityTier[] = ['low', 'medium', 'high']

export function nextQualityMode(mode: QualityMode): QualityMode {
  return mode === 'auto' ? 'high' : mode === 'high' ? 'low' : 'auto'
}

export class FrameQuality {
  mode: QualityMode
  tier: QualityTier
  fps = 0
  private averageMs = 0
  private elapsed = 0
  private frames = 0
  private stableWindows = 0
  private source: SampleSource = 'observed'
  private sequence = 0
  private readonly log: QualityDecision[] = []

  constructor(mode: QualityMode, initial: QualityTier) {
    this.mode = mode
    this.tier = mode === 'auto' ? initial : mode
  }

  setMode(mode: QualityMode) {
    if (this.mode === mode) return
    const from = this.tier
    this.mode = mode
    if (mode !== 'auto') this.tier = mode
    this.record(from, 'preference', 'user')
    this.resetWindow()
  }

  get history(): readonly QualityDecision[] {
    return this.log
  }

  resetWindow() {
    this.elapsed = 0
    this.frames = 0
    this.stableWindows = 0
  }

  sample(milliseconds: number, source: SampleSource = 'observed') {
    if (!(milliseconds > 0 && milliseconds <= 2500)) return
    if (source !== this.source) {
      this.resetWindow()
      this.source = source
    }
    this.elapsed += milliseconds
    this.frames++
    if (this.elapsed < 900) return
    this.averageMs = Math.round(this.elapsed * 100 / this.frames) / 100
    this.fps = Math.round(this.frames * 1000 / this.elapsed)
    this.elapsed = 0
    this.frames = 0
    if (this.mode !== 'auto') return
    const index = tiers.indexOf(this.tier)
    if (this.fps < 53 && index > 0) {
      const from = this.tier
      this.tier = tiers[index - 1]
      this.stableWindows = 0
      this.record(from, 'slow-window', source)
      return
    }
    // A full three seconds near v-sync is required before spending more GPU time.
    this.stableWindows = this.fps >= 59 ? this.stableWindows + 1 : 0
    if (this.stableWindows >= 3 && index < tiers.length - 1) {
      const from = this.tier
      this.tier = tiers[index + 1]
      this.stableWindows = 0
      this.record(from, 'stable-windows', source)
    }
  }

  private record(from: QualityTier, reason: QualityDecision['reason'], source: QualityDecision['source']) {
    this.log.push({
      sequence: ++this.sequence,
      mode: this.mode,
      from,
      to: this.tier,
      reason,
      fps: this.fps,
      averageMs: this.averageMs,
      source,
    })
    if (this.log.length > 24) this.log.shift()
  }
}
