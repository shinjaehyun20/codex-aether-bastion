import { ARMOR, ENEMIES, TOWERS, WAVES } from '../game/model'
import type { EnemyKind, TowerKind } from '../game/model'
import type { CodexProgress } from '../game/storage'
import { STAGE_IDS, STAGES, type StageId } from '../game/stages'
import { copy, enemyDescriptions, enemyNames, optionLabel, stageDescriptions, stageNames, towerDesc, towerName } from './copy'
import type { CopyKey, Language } from './copy'
import { unitArt } from './art'
import { icon } from './icons'

export const stageKeys = STAGE_IDS
export const stageArt = {
  bastion: new URL('./art/stage-bastion.webp', import.meta.url).href,
  canyon: new URL('./art/stage-canyon.webp', import.meta.url).href,
  multiring: new URL('./art/stage-multiring.webp', import.meta.url).href,
} satisfies Record<StageId, string>

const categories = ['towers', 'enemies', 'stages'] as const
type Category = typeof categories[number]
type FieldEntry = {
  id: TowerKind | EnemyKind | StageId
  name: string
  description: string
  image: string
  stats: readonly (readonly [CopyKey, number | string])[]
  unlocked: boolean
}
const conditions = { towers: 'unlockTower', enemies: 'unlockEnemy', stages: 'unlockStage' } as const
const achievements = { towers: 'builtOnce', enemies: 'defeatedOnce', stages: 'securedOnce' } as const

export function codexMarkup() {
  return `<section class="modal-layer" data-testid="codex-panel" role="dialog" aria-modal="true" aria-labelledby="codex-heading" hidden>
    <div class="modal panel codex-modal">
      <div class="dialog-heading"><h2 id="codex-heading"><span data-copy="codex"></span></h2>
        <button type="button" class="icon-button" data-testid="codex-close" data-label="close">${icon('cross')}</button></div>
      <div class="codex-category">
        <div class="codex-tabs" role="tablist" data-label="codex">
          ${categories.map(tab => `<button type="button" role="tab" id="codex-tab-${tab}" data-testid="codex-tab-${tab}" data-category="${tab}" aria-controls="codex-body"><span data-copy="${tab}"></span></button>`).join('')}
        </div><span class="codex-count"></span>
      </div>
      <div class="codex-body" id="codex-body" role="tabpanel">
        <div class="codex-index"></div><article class="codex-entry" aria-live="polite"></article>
      </div>
    </div></section>`
}

function entries(category: Category, language: Language, discovered: CodexProgress): FieldEntry[] {
  if (category === 'stages') {
    return stageKeys.map(id => ({
      id, name: optionLabel(language, stageNames[id]), description: optionLabel(language, stageDescriptions[id]),
      image: stageArt[id], unlocked: discovered.stages.includes(id),
      stats: [['routes', STAGES[id].paths.length], ['sites', STAGES[id].pads.length], ['campaignWaves', WAVES.length]],
    }))
  }
  if (category === 'enemies') {
    return (Object.keys(ENEMIES) as EnemyKind[]).map(id => ({
      id, name: optionLabel(language, enemyNames[id]), description: optionLabel(language, enemyDescriptions[id]),
      image: unitArt[id], unlocked: discovered.enemies.includes(id),
      stats: [['integrity', ENEMIES[id].hp], ['armor', `${Math.round(ARMOR[id] * 100)}%`], ['moveSpeed', ENEMIES[id].speed]],
    }))
  }
  return (Object.keys(TOWERS) as TowerKind[]).map(id => ({
    id, name: towerName(language, id), description: towerDesc(language, id),
    image: unitArt[id], unlocked: discovered.towers.includes(id),
    stats: [['damage', TOWERS[id].damage], ['range', TOWERS[id].range], ['cost', TOWERS[id].cost]],
  }))
}

export function mountCodex(modal: HTMLElement) {
  const buttons = [...modal.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const body = modal.querySelector<HTMLElement>('.codex-body')!
  const list = modal.querySelector<HTMLElement>('.codex-index')!
  const detail = modal.querySelector<HTMLElement>('.codex-entry')!
  const counter = modal.querySelector<HTMLElement>('.codex-count')!
  const indices: Record<Category, number> = { towers: 0, enemies: 0, stages: 0 }
  let category: Category = 'towers'
  let language: Language = 'ko'
  let progress: CodexProgress = { towers: [], enemies: [], stages: [] }
  let signature = ''

  function showEntry(items: FieldEntry[]) {
    const entry = items[indices[category]]
    const status = entry.unlocked ? achievements[category] : conditions[category]
    for (const [i, item] of [...list.children].entries()) item.setAttribute('aria-pressed', String(i === indices[category]))
    detail.innerHTML = `<div class="codex-portrait ${category}" data-discovered="${entry.unlocked}">
      <img src="${entry.image}" alt="" draggable="false"></div>
      <div class="entry-copy"><h3>${entry.name}</h3><p>${entry.description}</p>
      ${entry.unlocked ? `<dl class="entry-stats">${entry.stats.map(([name, value]) =>
        `<div><dt>${copy(language, name)}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
      <div class="entry-condition" data-discovered="${entry.unlocked}">${icon(entry.unlocked ? 'shield' : 'target')}${copy(language, status)}</div></div>`
  }

  function render() {
    const items = entries(category, language, progress)
    for (const button of buttons) {
      const selected = button.dataset.category === category
      button.setAttribute('aria-selected', String(selected))
      button.tabIndex = selected ? 0 : -1
    }
    body.setAttribute('aria-labelledby', `codex-tab-${category}`)
    counter.textContent = `${items.filter(item => item.unlocked).length} / ${items.length} ${copy(language, 'entries')}`
    list.innerHTML = items.map((entry, index) => `<button type="button" data-entry="${index}" data-testid="codex-entry-${entry.id}">
      <img src="${entry.image}" alt="" draggable="false"><span><strong>${entry.name}</strong><small>${copy(language, entry.unlocked ? 'unlocked' : 'locked')}</small></span></button>`).join('')
    showEntry(items)
  }
  for (const [i, button] of buttons.entries()) {
    button.addEventListener('click', () => {
      category = categories[i]
      render()
    })
    button.addEventListener('keydown', event => {
      const key = event.key
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(key)) return
      event.preventDefault()
      const next = key === 'Home' ? 0 : key === 'End' ? buttons.length - 1 :
        (i + (key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
      buttons[next].click()
      buttons[next].focus()
    })
  }
  list.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-entry]') : null
    if (!button) return
    indices[category] = Number(button.dataset.entry)
    showEntry(entries(category, language, progress))
  })
  return (nextLanguage: Language, nextProgress: CodexProgress) => {
    const next = [nextLanguage, ...categories.map(key => nextProgress[key].join(','))].join('/')
    if (signature === next) return
    signature = next
    language = nextLanguage
    progress = nextProgress
    render()
  }
}
