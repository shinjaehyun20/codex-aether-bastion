export type QualityMode = 'auto' | 'high' | 'low'
export type QualityTier = 'high' | 'medium' | 'low'
const tiers: readonly QualityTier[] = ['low', 'medium', 'high']

export function nextQualityMode(mode: QualityMode): QualityMode {
  return mode === 'auto' ? 'high' : mode === 'high' ? 'low' : 'auto'
}

export class FrameQuality {
  mode: QualityMode
  tier: QualityTier
  fps = 0
  private elapsed = 0
  private frames = 0
  private stableWindows = 0

  constructor(mode: QualityMode, initial: QualityTier) {
    this.mode = mode
    this.tier = mode === 'auto' ? initial : mode
  }

  setMode(mode: QualityMode) {
    this.mode = mode
    if (mode !== 'auto') this.tier = mode
    this.resetWindow()
  }

  resetWindow() {
    this.elapsed = 0
    this.frames = 0
    this.stableWindows = 0
  }

  sample(milliseconds: number) {
    if (!(milliseconds > 0 && milliseconds <= 2500)) return
    this.elapsed += milliseconds
    this.frames++
    if (this.elapsed < 900) return
    this.fps = Math.round(this.frames * 1000 / this.elapsed)
    this.elapsed = 0
    this.frames = 0
    if (this.mode !== 'auto') return
    const index = tiers.indexOf(this.tier)
    if (this.fps < 53 && index > 0) {
      this.tier = tiers[index - 1]
      this.stableWindows = 0
      return
    }
    // A full three seconds near v-sync is required before spending more GPU time.
    this.stableWindows = this.fps >= 59 ? this.stableWindows + 1 : 0
    if (this.stableWindows >= 3 && index < tiers.length - 1) {
      this.tier = tiers[index + 1]
      this.stableWindows = 0
    }
  }
}
