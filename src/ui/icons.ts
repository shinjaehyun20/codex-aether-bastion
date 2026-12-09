const masters = import.meta.glob<string>('../../art-src/icons/*.svg', {
  eager: true, import: 'default', query: '?raw',
})

type IconName =
  | 'bolt' | 'settings' | 'mark' | 'arrow' | 'wave' | 'enemy' | 'coin' | 'sound'
  | 'music' | 'quality' | 'pause' | 'restart' | 'play' | 'target' | 'stasis'
  | 'cross' | 'shield' | 'alert' | 'mouse' | 'help' | 'book' | 'speed'

export function icon(name: IconName, className = ''): string {
  const svg = masters[`../../art-src/icons/${name}.svg`]
  return svg.replace('<svg ', `<svg class="icon ${className}" aria-hidden="true" focusable="false" `)
}
