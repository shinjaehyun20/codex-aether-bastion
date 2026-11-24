const paths = {
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M4.9 4.9 7 7m10 10 2.1 2.1M2 12h3m14 0h3M4.9 19.1 7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="7"/>',
  mark: '<path d="M12 2 21 11.5 12 22 3 11.5Z"/><path d="m12 7 4 4.5-4 5-4-5Z" fill="currentColor" stroke="none"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  wave: '<path d="M4 21V4m0 1c3-3 6 3 9 0s5-1 7 0v10c-2-1-4-3-7 0s-6-3-9 0"/>',
  enemy: '<path d="M6 15a8 8 0 1 1 12 0l-1 4H7Z"/><path d="M9 19v2m6-2v2m-7-10h1m6 0h1m-5 4h2"/>',
  coin: '<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9Zm12 0c2 1 2 5 0 6m2-9c4 3 4 9 0 12"/>',
  music: '<path d="M10 18V6l10-3v12M10 7l10-3M6 21c2.2 0 4-1.3 4-3s-1.8-2.5-4-2-4 1.4-4 3 1.8 2 4 2Zm10-3c2.2 0 4-1.3 4-3s-1.8-2.5-4-2-4 1.4-4 3 1.8 2 4 2Z"/>',
  quality: '<path d="M4 19V14m5 5V9m6 10V5m5 14V2"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  restart: '<path d="M4 11a8 8 0 1 1 2 6m-2-7V4m0 6h6"/>',
  play: '<path d="m8 5 12 7-12 7Z" fill="currentColor" stroke="none"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5m-10 0h.01"/>',
  stasis: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 4 4-4m-8 16 4-4 4 4M3 11l5-1-1-5m10 14-1-5 5-1M7 19l1-5-5-1m18-2-5-1 1-5"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  shield: '<path d="m12 22-5-4a9 9 0 0 1-4-7V5l9-3 9 3v6a9 9 0 0 1-4 7Z"/><path d="m8 12 3 3 5-6"/>',
  alert: '<path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3h.01"/>',
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 5v5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01"/>',
} as const

export function icon(name: keyof typeof paths, className = ''): string {
  return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
