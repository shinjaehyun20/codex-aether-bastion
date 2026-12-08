import { SKILLS, TOWERS, WAVES, getWave } from '../game/model'
import type { Difficulty, EnemyKind, GameMode, GameState, SkillKind, TowerBranch, TowerKind } from '../game/model'
import type { QualityDecision } from '../game/quality'
import type { BestRecord, CodexProgress } from '../game/storage'
import { enemyStats, towerStats, upgradeCost } from '../game/simulation'
import { branchDescription, branchName, copy, difficulties, modes, optionLabel, seconds, skillDesc, skillName, towerDesc, towerName, towerRole, training, waveLabel } from './copy'
import type { CopyKey, Language } from './copy'
import { icon } from './icons'
import { STAGES, type StageId } from '../game/stages'
import { LINK_RADIUS, SYNERGIES, activeSynergies, wardenBoost, wardenTarget, type SynergyId } from '../game/synergies'
import { unitArt } from './art'
import { codexMarkup, mountCodex, stageArt, stageKeys } from './codex'
import { enemyNames, stageNames, stageDescriptions, synergyDescriptions, synergyNames } from './copy'

export { stageKeys }
const padIds = [...new Set(stageKeys.flatMap(id => STAGES[id].pads.map(pad => pad.id)))]
const synergyKeys = Object.keys(SYNERGIES) as SynergyId[]

export const towerKinds = ['vulcan', 'frost', 'sunburst', 'arc', 'rail', 'prism', 'warden'] as const
export const art = unitArt
export const modeKeys = ['campaign', 'endless'] as const
export const difficultyKeys = ['easy', 'normal', 'hell'] as const
const branches = ['power', 'control'] as const

type Overlay = 'settings' | 'tutorial' | 'codex' | null
interface ViewState {
  entered: boolean
  build: TowerKind | null
  selected: string | null
  ability: SkillKind | null
  overlay: Overlay
  menuStage: StageId
  stageRecords: Readonly<Record<StageId, BestRecord>>
  codex: CodexProgress
  menuMode: GameMode
  menuDifficulty: Difficulty
  best: BestRecord
  saved: boolean
  saveDamaged: boolean
  contextLost: boolean
}

const localized = (key: CopyKey) => `<span data-copy="${key}"></span>`
const label = (key: CopyKey) => `data-label="${key}"`

function toolbarButton(id: string, name: CopyKey, glyph: Parameters<typeof icon>[0], toggle = false) {
  return `<button type="button" class="icon-button" data-testid="${id}" ${label(name)}${toggle ? ' aria-pressed="true"' : ''}>${icon(glyph)}</button>`
}

function towerButton(kind: TowerKind, index: number) {
  return `<button type="button" data-testid="build-${kind}" aria-pressed="false" class="tower-card ${kind}">
    <span class="card-edge"></span><kbd>${index + 1}</kbd><img src="${art[kind]}" alt="" draggable="false">
    <span class="tower-copy"><strong></strong><small></small><span class="price">${icon('coin')}${TOWERS[kind].cost}</span></span>
  </button>`
}

function skillButton(kind: SkillKind, key: string) {
  return `<button type="button" data-testid="skill-${kind}" class="skill-card ${kind}"${kind === 'strike' ? ' aria-pressed="false"' : ''}>
    <span class="cooldown-fill"></span><kbd>${key}</kbd>${icon(kind === 'strike' ? 'target' : 'stasis', 'skill-glyph')}
    <span><strong></strong><small data-testid="cooldown-${kind}"></small></span>
  </button>`
}

function branchButton(branch: TowerBranch, id: string) {
  return `<button type="button" class="branch-choice ${branch}" data-testid="${id}">
    <span class="branch-title">${icon(branch === 'power' ? 'bolt' : 'stasis')}<strong></strong></span>
    <span class="branch-comparison"></span><span class="branch-price">${icon('coin')} <b></b></span>
  </button>`
}

export function formatClock(value: number) {
  const time = Math.floor(value)
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`
}

export function mountHud(root: HTMLElement, initialLanguage: Language) {
  root.innerHTML = `
    <canvas data-testid="game-canvas" ${label('battlefield')}></canvas>
    <div class="screen-vignette" aria-hidden="true"></div>
    <div id="pad-layer" class="pad-layer" hidden>
      ${padIds.map(id => `<button type="button" data-testid="pad-${id}" data-pad="${id}" class="pad-button"><span></span></button>`).join('')}
    </div>

    <header id="hud-top" class="hud-top" hidden>
      <div class="brand">${icon('mark')}<span>AETHER <i>BASTION</i></span><small>3D</small></div>
      <div class="mission-stats">
        <div class="stat">${icon('wave')}<div>${localized('wave')}<strong><b data-testid="wave">0</b><i id="wave-total"></i></strong></div></div>
        <div class="stat">${icon('enemy')}<div>${localized('remaining')}<strong data-testid="remaining">0</strong></div></div>
        <div class="stat stat-gold">${icon('coin')}<div>${localized('gold')}<strong data-testid="gold">0</strong></div></div>
      </div>
      <div class="core-vitals">
        <div class="core-label"><span>${icon('shield')} ${localized('health')}</span><strong><b data-testid="core-hp">0</b><i> / <b id="core-max">0</b></i></strong></div>
        <div class="core-track" role="progressbar" ${label('health')} aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><div id="core-fill"></div></div>
      </div>
      <div class="tools" ${label('settings')}>
        <div class="fps-meter" data-testid="fps-meter" aria-label="FPS"><b>–</b><span>FPS</span></div>
        ${toolbarButton('sound', 'sound', 'sound', true)}
        ${toolbarButton('music', 'music', 'music', true)}
        ${toolbarButton('quality', 'quality', 'quality')}
        ${toolbarButton('settings', 'settings', 'settings')}
        <button type="button" class="icon-button speed-toggle" data-testid="speed-toggle" ${label('speed')} aria-keyshortcuts="X">1×</button>
        ${toolbarButton('codex-open', 'codex', 'book')}
        ${toolbarButton('pause', 'pause', 'pause')}
        ${toolbarButton('restart', 'restart', 'restart')}
      </div>
    </header>

    <div id="boss-health" class="boss-hud" data-testid="boss-hud" hidden>
      <div class="boss-label"><strong>${localized('boss')}</strong><span id="boss-health-text"></span></div>
      <div class="boss-track" role="progressbar" ${label('bossHealth')} aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><div id="boss-fill"></div><i></i></div>
      <div class="boss-status"><span data-testid="boss-phase"></span><span id="boss-weak"></span></div>
    </div>

    <aside id="mission-panel" class="mission panel" hidden>
      <div class="panel-label">${icon('mark')} ${localized('mission')} <span id="mission-mode"></span></div>
      <div class="mission-status" data-testid="phase"></div>
      <p id="objective"></p>
      <div id="wave-track" class="wave-track" role="progressbar" ${label('progress')} aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        ${WAVES.map((_, index) => `<span class="wave-segment${index === WAVES.length - 1 ? ' last' : ''}"><i></i></span>`).join('')}
      </div>
      <div class="wave-intel" data-testid="wave-preview" hidden></div>
    </aside>

    <aside data-testid="upgrade-panel" class="inspector panel" ${label('upgradePanel')} hidden>
      <div class="panel-label">${icon('target')} ${localized('inspect')}
        <button type="button" class="icon-button close" id="close-inspector" ${label('closeInspector')}>${icon('cross')}</button>
      </div>
      <div class="inspect-hero">
        <div><div class="inspect-role" id="inspect-role"></div><h2 id="inspect-title"></h2>
        <div class="level-bar"><span id="inspect-level"></span><i></i><i></i><i></i></div>
        <div id="inspect-specialization"></div></div>
        <img id="inspect-art" src="${art.vulcan}" alt="" draggable="false">
      </div>
      <div class="inspect-stats">
        <div>${localized('damage')}<strong id="inspect-damage"></strong></div>
        <div>${localized('range')}<strong id="inspect-range"></strong></div>
        <div>${localized('rate')}<strong id="inspect-rate"></strong></div>
      </div>
      <p id="inspect-desc"></p>
      <div class="synergy-active" data-testid="synergy-active" hidden></div>
      <div id="branches">
        <div class="branch-label">${localized('branch')}</div>
        <div class="branch-choices">${branchButton('power', 'branch-alpha')}${branchButton('control', 'branch-beta')}</div>
      </div>
      <button type="button" id="upgrade-level" class="primary full" hidden></button>
    </aside>

    <div class="alert-flash" id="alert-flash" aria-hidden="true"></div>
    <div id="announcement" class="announcement" role="status" hidden></div>
    <div id="aim-hint" class="aim-hint" hidden>${icon('target')} ${localized('strikeAim')} <kbd>ESC</kbd></div>

    <footer id="hud-bottom" class="hud-bottom" hidden>
      <section class="build-dock" ${label('structures')}>
        <div class="dock-label">${localized('structures')}<span id="build-hint"></span></div>
        <div class="tower-list">${towerKinds.map(towerButton).join('')}</div>
      </section>
      <section class="command-dock" ${label('support')}>
        <div class="dock-label">${localized('support')}<button type="button" id="help" class="help-button" ${label('help')}>${icon('help')}</button></div>
        <div class="command-list">${skillButton('strike', 'Q')}${skillButton('stasis', 'E')}
          <button type="button" class="primary wave-button" data-testid="start-wave">${icon('play')} <span id="wave-command"></span><kbd>SPACE</kbd></button>
        </div>
      </section>
    </footer>

    <section class="title-overlay" data-testid="title-overlay" aria-labelledby="title-heading">
      <div class="title-brand">${icon('mark')}<span>AETHER BASTION <i>3D</i></span></div>
      <div class="title-tools">${toolbarButton('title-codex', 'codex', 'book')}${toolbarButton('title-settings', 'settings', 'settings')}${toolbarButton('open-tutorial', 'tutorial', 'help')}</div>
      <div class="title-content">
        <h1 id="title-heading"><span>AETHER</span><span>BASTION</span></h1>
        <p>${localized('tagline')}</p>
        <div class="operation-menu">
          <div class="stage-selection" role="group" ${label('stageSelect')}>
            ${stageKeys.map(id => `<button data-testid="stage-${id}" class="stage-card" type="button" aria-pressed="false">
              <img src="${stageArt[id]}" alt="" draggable="false">
              <span class="stage-caption"><strong></strong><small></small></span></button>`).join('')}
          </div>
          <div class="stage-brief" id="stage-brief"></div>
          <div class="selection-row" role="group" ${label('gameMode')}>${localized('gameMode')}<div>${modeKeys.map(key => `<button type="button" data-testid="mode-${key}" aria-pressed="false"></button>`).join('')}</div></div>
          <div class="selection-row" role="group" ${label('difficulty')}>${localized('difficulty')}<div>${difficultyKeys.map(key => `<button type="button" data-testid="difficulty-${key}" aria-pressed="false"></button>`).join('')}</div></div>
          <div class="personal-best" id="personal-best">${icon('mark')} ${localized('record')}<strong data-testid="best-score">0</strong></div>
        </div>
        <button type="button" class="primary enter-button" data-testid="enter-game">${localized('enter')} ${icon('arrow')}</button>
        <button type="button" class="secondary continue-button" data-testid="continue-game" hidden>${localized('continue')} ${icon('play')}</button>
        <div class="save-recovery" data-testid="save-recovery" role="status" hidden>${icon('alert')} ${localized('saveDamaged')}</div>
      </div>
      <div class="title-controls">${icon('mouse')} ${localized('rotate')}<i></i>${localized('zoom')}</div>
    </section>

    <section id="pause-overlay" class="modal-layer" aria-modal="true" role="dialog" aria-labelledby="pause-title" hidden>
      <div class="modal panel pause-modal">
        ${icon('pause', 'modal-emblem')}
        <h2 id="pause-title">${localized('pause')}</h2>
        <div class="control-list">
          <span><kbd>1–7</kbd> ${localized('pickTower')}</span><span><kbd>Q</kbd> <span id="hint-strike"></span></span>
          <span><kbd>SPACE</kbd> ${localized('startWave')}</span><span><kbd>E</kbd> <span id="hint-stasis"></span></span>
          <span><kbd>C</kbd> ${localized('codex')}</span><span><kbd>X</kbd> ${localized('speed')}</span>
          <span><kbd>M</kbd> ${localized('sound')}</span><span><kbd>B</kbd> ${localized('music')}</span>
        </div>
        <button type="button" class="primary full" data-testid="resume">${localized('resume')} ${icon('play')}</button>
        <button type="button" class="secondary full" id="pause-settings">${localized('settings')} ${icon('settings')}</button>
        <button type="button" class="secondary full" id="pause-restart">${localized('fullRestart')} ${icon('restart')}</button>
      </div>
    </section>

    <section data-testid="result" class="modal-layer result-layer" aria-modal="true" role="dialog" aria-labelledby="result-heading" hidden>
      <div class="modal panel result-modal">
        <div class="result-emblem" id="result-emblem"></div>
        <h2 id="result-heading" data-testid="result-title"></h2>
        <p id="result-summary"></p>
        <div class="result-total">${localized('score')}<strong data-testid="score-total">0</strong></div>
        <div class="result-stats">
          <div>${localized('reached')}<strong id="result-wave"></strong></div>
          <div>${localized('kills')}<strong id="result-kills"></strong></div>
          <div>${localized('time')}<strong id="result-time"></strong></div>
        </div>
        <dl class="score-breakdown" data-testid="score-breakdown">
          ${(['kills', 'waveScore', 'bossScore', 'weakScore', 'coreScore'] as const).map((item) => `<div><dt>${localized(item)}</dt><dd></dd></div>`).join('')}
        </dl>
        <button type="button" class="primary full" id="result-restart">${localized('retry')} ${icon('restart')}</button>
        <button type="button" class="secondary full" id="result-title-back">${localized('backTitle')}</button>
      </div>
    </section>

    <section class="modal-layer" id="settings-overlay" data-testid="settings-panel" aria-modal="true" role="dialog" aria-labelledby="settings-heading" hidden>
      <div class="modal panel settings-modal">
        <div class="dialog-heading"><h2 id="settings-heading">${localized('settings')}</h2><button class="icon-button" id="settings-close" type="button" ${label('close')}>${icon('cross')}</button></div>
        <label class="setting-row">${localized('soundVolume')}<input data-testid="sound-volume" type="range" min="0" max="100" step="1"><output id="sound-number"></output></label>
        <label class="setting-row">${localized('musicVolume')}<input data-testid="music-volume" type="range" min="0" max="100" step="1"><output id="music-number"></output></label>
        <label class="setting-row">${localized('language')}<select data-testid="language"><option value="ko">한국어</option><option value="en">English</option></select></label>
        <label class="setting-row">${localized('quality')}<select data-testid="quality-select">
          <option value="auto" data-copy="auto"></option><option value="high" data-copy="high"></option><option value="low" data-copy="low"></option>
        </select></label>
        <label class="setting-row">${localized('speed')}<select data-testid="speed-select">
          <option value="1">1×</option><option value="2">2×</option><option value="3">3×</option>
        </select></label>
        <details class="quality-history">
          <summary>${localized('qualityHistory')}</summary>
          <p id="quality-history-empty">${localized('qualityNoEvents')}</p>
          <ol data-testid="quality-log" reversed></ol>
        </details>
        <div class="settings-actions">
          <button class="secondary full" type="button" data-testid="settings-codex">${localized('codex')} ${icon('book')}</button>
          <button class="secondary full" type="button" data-testid="settings-restart">${localized('fullRestart')} ${icon('restart')}</button>
          <button class="primary full" type="button" data-testid="save-game">${localized('save')} ${icon('mark')}</button>
          <button class="secondary full" type="button" data-testid="reset-save">${localized('resetSave')} ${icon('restart')}</button>
          <button class="secondary full" type="button" data-testid="install-pwa" hidden>${localized('install')} ${icon('arrow')}</button>
        </div>
        <p id="settings-status" aria-live="polite" hidden></p>
      </div>
    </section>

    <section class="modal-layer" id="tutorial-overlay" data-testid="tutorial" aria-modal="true" role="dialog" aria-labelledby="tutorial-heading" hidden>
      <div class="modal panel tutorial-modal">
        <div class="training-progress"><span>${localized('tutorial')}</span><b data-testid="tutorial-step">1 / 3</b></div>
        <div class="training-icon" id="training-icon"></div>
        <h2 id="tutorial-heading"></h2>
        <p id="tutorial-body"></p>
        <button class="primary full" type="button" data-testid="tutorial-next">${localized('next')} ${icon('arrow')}</button>
        <button class="secondary full" type="button" data-testid="tutorial-skip">${localized('skip')}</button>
      </div>
    </section>

    ${codexMarkup()}

    <section class="graphics-recovery" data-testid="graphics-recovery" role="status" aria-live="polite" hidden>
      <div class="panel">
        ${icon('alert')}
        <h2>${localized('lost')}</h2>
        <p id="graphics-recovery-pending">${localized('recoveryPaused')}</p>
        <p id="graphics-recovery-failed" hidden>${localized('recoveryFailed')}</p>
      </div>
    </section>

    <span class="sr-only" data-testid="kills">0</span>
  `

  function select<T extends HTMLElement = HTMLElement>(selector: string): T {
    const node = root.querySelector<T>(selector)
    if (!node) throw new Error(`HUD element missing: ${selector}`)
    return node
  }
  function test<T extends HTMLElement = HTMLElement>(id: string): T {
    return select<T>(`[data-testid="${id}"]`)
  }

  const ui = {
    canvas: test<HTMLCanvasElement>('game-canvas'), title: test('title-overlay'), enter: test<HTMLButtonElement>('enter-game'),
    continueGame: test<HTMLButtonElement>('continue-game'), modeButtons: modeKeys.map(key => test<HTMLButtonElement>(`mode-${key}`)),
    saveRecovery: test('save-recovery'),
    stageButtons: stageKeys.map(id => test<HTMLButtonElement>(`stage-${id}`)),
    speed: test<HTMLButtonElement>('speed-toggle'), speedSelect: test<HTMLSelectElement>('speed-select'),
    openCodex: test<HTMLButtonElement>('codex-open'), settingsCodex: test<HTMLButtonElement>('settings-codex'),
    titleCodex: test<HTMLButtonElement>('title-codex'), settingsRestart: test<HTMLButtonElement>('settings-restart'),
    codexOverlay: test('codex-panel'), codexClose: test<HTMLButtonElement>('codex-close'),
    difficultyButtons: difficultyKeys.map(key => test<HTMLButtonElement>(`difficulty-${key}`)),
    top: select('#hud-top'), bottom: select('#hud-bottom'), pads: select('#pad-layer'), mission: select('#mission-panel'),
    inspector: test('upgrade-panel'), phase: test('phase'), objective: select('#objective'), wave: test('wave'),
    remaining: test('remaining'), gold: test('gold'), hp: test('core-hp'), max: select('#core-max'),
    fill: select('#core-fill'), kills: test('kills'), boss: select('#boss-health'), bossFill: select('#boss-fill'),
    bossHealth: select('#boss-health-text'), notice: select('#announcement'), aim: select('#aim-hint'),
    flash: select('#alert-flash'), progress: select('#wave-track'),
    start: test<HTMLButtonElement>('start-wave'), waveCommand: select('#wave-command'),
    sound: test<HTMLButtonElement>('sound'), music: test<HTMLButtonElement>('music'), quality: test<HTMLButtonElement>('quality'),
    fps: test('fps-meter'), pause: test<HTMLButtonElement>('pause'), restart: test<HTMLButtonElement>('restart'), resume: test<HTMLButtonElement>('resume'),
    pauseOverlay: select('#pause-overlay'), result: test('result'), resultTitle: test('result-title'),
    resultRestart: select<HTMLButtonElement>('#result-restart'), resultTitleBack: select<HTMLButtonElement>('#result-title-back'),
    pauseRestart: select<HTMLButtonElement>('#pause-restart'), help: select<HTMLButtonElement>('#help'),
    upgrade: select<HTMLButtonElement>('#upgrade-level'), close: select<HTMLButtonElement>('#close-inspector'),
    branchButtons: { power: test<HTMLButtonElement>('branch-alpha'), control: test<HTMLButtonElement>('branch-beta') },
    buildHint: select('#build-hint'), buildButtons: towerKinds.map((kind) => test<HTMLButtonElement>(`build-${kind}`)),
    padButtons: padIds.map(id => test<HTMLButtonElement>(`pad-${id}`)),
    skillButtons: { strike: test<HTMLButtonElement>('skill-strike'), stasis: test<HTMLButtonElement>('skill-stasis') },
    cooldowns: { strike: test('cooldown-strike'), stasis: test('cooldown-stasis') },
    settings: test<HTMLButtonElement>('settings'), titleSettings: test<HTMLButtonElement>('title-settings'),
    pauseSettings: select<HTMLButtonElement>('#pause-settings'), settingsOverlay: test('settings-panel'),
    settingsClose: select<HTMLButtonElement>('#settings-close'), settingsStatus: select('#settings-status'),
    soundVolume: test<HTMLInputElement>('sound-volume'), musicVolume: test<HTMLInputElement>('music-volume'),
    language: test<HTMLSelectElement>('language'), qualitySelect: test<HTMLSelectElement>('quality-select'),
    save: test<HTMLButtonElement>('save-game'), resetSave: test<HTMLButtonElement>('reset-save'), install: test<HTMLButtonElement>('install-pwa'),
    openTutorial: test<HTMLButtonElement>('open-tutorial'), tutorial: test('tutorial'),
    tutorialNext: test<HTMLButtonElement>('tutorial-next'), tutorialSkip: test<HTMLButtonElement>('tutorial-skip'),
    graphicsRecovery: test('graphics-recovery'),
    graphicsPending: select('#graphics-recovery-pending'), graphicsFailed: select('#graphics-recovery-failed'),
  }

  const set = (node: HTMLElement, value: number | string) => {
    const next = String(value)
    if (node.textContent !== next) node.textContent = next
  }
  const fixedCopy = [...root.querySelectorAll<HTMLElement>('[data-copy]')]
  const fixedLabels = [...root.querySelectorAll<HTMLElement>('[data-label]')]
  const progressBars = [...ui.progress.querySelectorAll<HTMLElement>('.wave-segment')]
  const levelBars = [...ui.inspector.querySelectorAll<HTMLElement>('.level-bar i')]
  const scoreRows = [...root.querySelectorAll<HTMLElement>('.score-breakdown dd')]
  const padButtons = new Map(ui.padButtons.map(button => [button.dataset.pad!, button]))
  const padButton = (id: string) => padButtons.get(id)
  const updateCodex = mountCodex(ui.codexOverlay)
  const stageBrief = select('#stage-brief')
  const preview = test('wave-preview')
  const synergy = test('synergy-active')
  const waveTotal = select('#wave-total')
  const missionMode = select('#mission-mode')
  const towerArt = select<HTMLImageElement>('#inspect-art')
  const towerTitle = select('#inspect-title')
  const towerRoleLabel = select('#inspect-role')
  const towerLevel = select('#inspect-level')
  const towerSpecialization = select('#inspect-specialization')
  const damage = select('#inspect-damage')
  const range = select('#inspect-range')
  const rate = select('#inspect-rate')
  const desc = select('#inspect-desc')
  const branchPanel = select('#branches')
  const legacyUpgrade = select('[data-testid="branch-alpha"] .branch-price')
  const bestPanel = select('#personal-best')
  const bestValue = test('best-score')
  const bossPhase = test('boss-phase')
  const bossWeak = select('#boss-weak')
  const resultTotal = test('score-total')
  const resultEmblem = select('#result-emblem')
  const resultSummary = select('#result-summary')
  const resultWave = select('#result-wave')
  const resultKills = select('#result-kills')
  const resultTime = select('#result-time')
  const soundNumber = select('#sound-number')
  const musicNumber = select('#music-number')
  const fpsValue = select('[data-testid="fps-meter"] b')
  const qualityList = test<HTMLOListElement>('quality-log')
  const qualityEmpty = select('#quality-history-empty')
  const tutorialTitle = select('#tutorial-heading')
  const tutorialBody = select('#tutorial-body')
  const tutorialIcon = select('#training-icon')
  const tutorialStep = test('tutorial-step')
  let language = initialLanguage
  let previousStage: StageId | undefined
  let previousPreview = ''
  let previousQualityLog = ''
  let previousTower = ''
  let previousResult = ''
  let hadPause = false
  let hadResult = false

  function setLanguage(next: Language) {
    language = next
    document.documentElement.lang = next
    for (const element of fixedCopy) set(element, copy(language, element.dataset.copy as CopyKey))
    for (const element of fixedLabels) {
      const text = copy(language, element.dataset.label as CopyKey)
      element.setAttribute('aria-label', text)
      if (element instanceof HTMLButtonElement) element.title = text
    }
    towerKinds.forEach((kind, index) => {
      const button = ui.buildButtons[index]
      const pairHints = synergyKeys.filter(key => SYNERGIES[key].pair.some(item => item === kind)).map(key => {
        const other = SYNERGIES[key].pair.find(item => item !== kind)!
        return `${towerName(language, other)} · ${optionLabel(language, synergyNames[key])}`
      })
      const linkHint = kind === 'warden' ? copy(language, 'relayNearest') : copy(language, 'relayReceives')
      button.title = [towerRole(language, kind), towerDesc(language, kind), `${copy(language, 'range')} ${TOWERS[kind].range}`,
        ...pairHints.map(hint => `${copy(language, 'synergy')} (≤ ${LINK_RADIUS}) · ${hint}`), linkHint].join('\n')
      button.setAttribute('aria-keyshortcuts', String(index + 1))
      set(button.querySelector('strong')!, towerName(language, kind))
      set(button.querySelector('small')!, towerRole(language, kind))
    })
    for (const kind of ['strike', 'stasis'] as const) {
      const button = ui.skillButtons[kind]
      button.title = skillDesc(language, kind)
      button.setAttribute('aria-label', skillName(language, kind))
      set(button.querySelector('strong')!, skillName(language, kind))
      set(select(`#hint-${kind}`), skillName(language, kind))
    }
    stageKeys.forEach((id, index) => {
      set(ui.stageButtons[index].querySelector('strong')!, optionLabel(language, stageNames[id]))
      ui.stageButtons[index].title = optionLabel(language, stageDescriptions[id])
    })
    modeKeys.forEach((key, index) => set(ui.modeButtons[index], optionLabel(language, modes[key])))
    difficultyKeys.forEach((key, index) => set(ui.difficultyButtons[index], optionLabel(language, difficulties[key])))
    previousTower = ''
    previousResult = ''
  }

  const number = (value: number) => value.toLocaleString(language === 'ko' ? 'ko-KR' : 'en-US')

  function showTutorial(index: number) {
    const step = training[index]
    tutorialIcon.innerHTML = icon(step.icon)
    set(tutorialStep, `${index + 1} / ${training.length}`)
    set(tutorialTitle, optionLabel(language, step.title))
    set(tutorialBody, optionLabel(language, step.body))
    set(ui.tutorialNext.querySelector('span')!, copy(language, index === training.length - 1 ? 'finish' : 'next'))
  }

  function updateAudioLabels(soundVolume: number, musicVolume: number) {
    set(soundNumber, `${soundVolume}%`)
    set(musicNumber, `${musicVolume}%`)
  }

  function showFps(fps: number) {
    set(fpsValue, fps || '–')
    ui.fps.classList.toggle('limited', fps > 0 && fps < 50)
  }

  function showQualityHistory(history: readonly QualityDecision[]) {
    const signature = `${language}/${history.at(-1)?.sequence ?? 0}`
    if (signature === previousQualityLog) return
    previousQualityLog = signature
    qualityEmpty.hidden = history.length > 0
    const entries = history.slice(-6).reverse().map(entry => {
      const row = document.createElement('li')
      row.value = entry.sequence
      const title = document.createElement('strong')
      const reason = entry.reason === 'preference' ? 'qualityManual' : entry.reason === 'slow-window' ? 'qualitySlow' : 'qualityStable'
      title.textContent = `${copy(language, entry.from)} → ${copy(language, entry.to)}`
      const description = document.createElement('span')
      const sampleLabel = entry.source === 'test-input' ? ` · ${copy(language, 'qualityTest')}` : ''
      const measurements = entry.averageMs > 0 ? ` · ${entry.fps} FPS · ${entry.averageMs.toFixed(2)} ms` : ''
      description.textContent = copy(language, reason) + measurements + sampleLabel
      row.append(title, description)
      return row
    })
    qualityList.replaceChildren(...entries)
  }

  function showPreview(state: GameState) {
    const next = getWave(state.wave + 1, state.mode, state.stage, state.legacyThrough)
    const counts = new Map<EnemyKind, number>()
    for (const { kind } of next.schedule) counts.set(kind, (counts.get(kind) ?? 0) + 1)
    const base = getWave(1, state.mode, state.stage)
    const density = (wave: typeof next, round: number, difficulty: Difficulty) => {
      const profile = { wave: round, mode: state.mode, stage: state.stage, legacyThrough: 0, difficulty }
      return wave.schedule.reduce((hp, spawn) => hp + enemyStats(profile, spawn.kind).maxHp, 0) / Math.max(1, wave.duration)
    }
    const threat = density(next, state.wave + 1, state.difficulty) / density(base, 1, 'normal')
    const bossKey = next.bossRank === 'mid' ? 'midBoss' : next.bossRank === 'prime' ? 'primeBoss' : 'bossPresent'
    preview.innerHTML = `<div class="intel-header"><strong>${copy(language, 'nextIntel')}</strong><b>${state.wave + 1}</b></div>
      <div class="intel-name">${waveLabel(language, next.name, state.wave + 1)}</div>
      <dl class="intel-roster">${[...counts].map(([kind, count]) =>
        `<div><dt><img src="${unitArt[kind]}" alt=""><span>${optionLabel(language, enemyNames[kind])}</span></dt><dd>×${count}</dd></div>`).join('')}</dl>
      <div class="intel-summary"><span title="${copy(language, 'threatBase')}">${copy(language, 'threat')} ${threat.toFixed(1)}×</span>
        <span class="${next.isBoss ? 'incoming-boss' : ''}">${copy(language, next.isBoss ? bossKey : 'noBoss')}</span></div>`
  }

  function update(state: GameState, view: ViewState) {
    const { entered, build, selected, ability, overlay, menuMode, menuDifficulty, best, saved, saveDamaged, contextLost } = view
    const active = state.phase === 'wave' || state.phase === 'boss'
    const result = state.phase === 'victory' || state.phase === 'defeat'
    const playing = entered && !result && !state.paused && !overlay && !contextLost
    const tower = state.towers.find((item) => item.padId === selected)
    const first = state.wave === 0
    const wave = first ? null : getWave(state.wave, state.mode, state.stage, state.legacyThrough)
    if (previousStage !== state.stage) {
      const pads = new Set(STAGES[state.stage].pads.map(pad => pad.id))
      for (const [id, button] of padButtons) button.hidden = !pads.has(id)
      previousStage = state.stage
    }
    ui.codexOverlay.hidden = overlay !== 'codex'
    ui.codexOverlay.inert = contextLost
    if (overlay === 'codex') updateCodex(language, view.codex)
    ui.settingsRestart.hidden = !entered || result
    set(ui.speed, `${state.speed}×`)
    ui.speed.setAttribute('aria-label', `${copy(language, 'speed')} · ${state.speed}×`)
    ui.speedSelect.value = String(state.speed)
    if (!entered) {
      stageKeys.forEach((id, index) => {
        const card = ui.stageButtons[index]
        const record = view.stageRecords[id]
        card.setAttribute('aria-pressed', String(id === view.menuStage))
        const score = record.score || record.wave ? `${number(record.score)} ${copy(language, 'points')}` : copy(language, 'noRecord')
        const cleared = view.codex.stages.includes(id)
        set(card.querySelector('small')!, `${score} · ${copy(language, cleared ? 'cleared' : 'uncleared')}`)
      })
      set(stageBrief, optionLabel(language, stageDescriptions[view.menuStage]))
    }

    ui.title.hidden = entered
    ui.title.inert = !!overlay || contextLost
    ui.top.hidden = !entered
    ui.top.inert = result || state.paused || !!overlay || contextLost
    ui.bottom.hidden = !entered || result
    ui.bottom.inert = !playing
    ui.pads.hidden = !playing
    ui.mission.hidden = !playing || !!tower
    ui.inspector.hidden = !playing || !tower
    ui.pauseOverlay.hidden = !entered || !state.paused || result || !!overlay
    ui.pauseOverlay.inert = contextLost
    ui.result.hidden = !result
    ui.result.inert = !!overlay || contextLost
    ui.settingsOverlay.hidden = overlay !== 'settings'
    ui.settingsOverlay.inert = contextLost
    ui.tutorial.hidden = overlay !== 'tutorial'
    ui.tutorial.inert = contextLost
    ui.aim.hidden = !playing || ability !== 'strike'
    ui.canvas.classList.toggle('aiming', playing && ability === 'strike')
    ui.continueGame.hidden = !saved
    ui.saveRecovery.hidden = !saveDamaged
    ui.save.hidden = !entered || result
    ui.resetSave.hidden = entered || !saved
    bestPanel.hidden = menuMode !== 'endless'
    set(bestValue, `${number(best.score)} ${copy(language, 'points')} · ${copy(language, 'wave')} ${best.wave}`)
    modeKeys.forEach((key, index) => ui.modeButtons[index].setAttribute('aria-pressed', String(key === menuMode)))
    difficultyKeys.forEach((key, index) => ui.difficultyButtons[index].setAttribute('aria-pressed', String(key === menuDifficulty)))

    if (state.paused && !hadPause && !overlay) ui.resume.focus()
    if (result && !hadResult) ui.resultRestart.focus()
    hadPause = state.paused
    hadResult = result
    set(ui.wave, state.wave)
    set(waveTotal, state.mode === 'endless' ? ' / ∞' : ` / ${WAVES.length}`)
    set(ui.remaining, state.remaining)
    set(ui.gold, state.gold)
    set(ui.hp, state.coreHp)
    set(ui.max, state.coreMaxHp)
    set(ui.kills, state.kills)
    const hp = state.coreHp / state.coreMaxHp
    ui.fill.style.width = `${hp * 100}%`
    ui.fill.parentElement?.setAttribute('aria-valuenow', String(Math.round(hp * 100)))
    ui.fill.classList.toggle('danger', hp < .25)
    set(missionMode, optionLabel(language, difficulties[state.difficulty]))
    const phaseLabel = state.phase === 'boss' ? copy(language, 'fightBoss')
      : active && wave ? waveLabel(language, wave.name, state.wave)
      : copy(language, first ? 'preparation' : 'resupply')
    set(ui.phase, phaseLabel)
    set(ui.objective, state.phase === 'boss' ? copy(language, 'bossObjective')
      : active ? copy(language, 'reinforce') : first ? copy(language, 'arrange')
      : `${copy(language, 'nextWave')} · ${seconds(language, state.countdown)}`)
    const progressIndex = first ? 0 : ((state.wave - 1) % WAVES.length) + 1
    for (const [index, bar] of progressBars.entries()) {
      const waveIndex = index + 1
      const value = waveIndex < progressIndex || (waveIndex === progressIndex && !active) ? 1 : waveIndex === progressIndex ? state.progress : 0
      bar.style.setProperty('--progress', `${Math.max(0, Math.min(1, value)) * 100}%`)
    }
    ui.progress.setAttribute('aria-valuenow', String(Math.round((active ? state.progress : first ? 0 : 1) * 100)))
    preview.hidden = active || !playing || !!tower
    if (!preview.hidden) {
      const key = `${language}/${state.stage}/${state.difficulty}/${state.mode}/${state.wave}`
      if (previousPreview !== key) {
        previousPreview = key
        showPreview(state)
      }
    }
    ui.start.disabled = !playing || active
    ui.start.classList.toggle('running', active)
    set(ui.waveCommand, active ? copy(language, 'waveRunning') : first ? copy(language, 'startWave')
      : `${copy(language, 'nextWave')} · ${seconds(language, state.countdown)}`)
    set(ui.buildHint, copy(language, build ? 'selectPad' : 'chooseTower'))
    towerKinds.forEach((kind, index) => {
      const button = ui.buildButtons[index]
      button.setAttribute('aria-pressed', String(build === kind))
      button.disabled = !playing || state.gold < TOWERS[kind].cost
    })
    for (const kind of ['strike', 'stasis'] as const) {
      const cd = state.cooldowns[kind]
      const button = ui.skillButtons[kind]
      button.disabled = !playing || !active || cd > 0
      button.classList.toggle('armed', ability === kind)
      if (kind === 'strike') button.setAttribute('aria-pressed', String(ability === kind))
      button.style.setProperty('--cooldown', `${cd / SKILLS[kind].cooldown * 100}%`)
      set(ui.cooldowns[kind], cd > 0 ? seconds(language, cd) : copy(language, ability === kind ? 'aiming' : 'ready'))
    }

    const boss = state.enemies.find((item) => item.kind === 'boss')
    ui.boss.hidden = !playing || !boss
    if (boss) {
      set(ui.boss.querySelector('strong')!, copy(language, boss.bossRank === 'mid' ? 'midBoss' : boss.bossRank === 'prime' ? 'primeBoss' : 'boss'))
      const share = Math.max(0, boss.hp / boss.maxHp) * 100
      ui.bossFill.style.width = `${share}%`
      ui.bossFill.parentElement?.setAttribute('aria-valuenow', String(Math.round(share)))
      ui.boss.classList.toggle('frenzy', boss.bossPhase === 2)
      set(ui.bossHealth, `${Math.ceil(boss.hp)} / ${boss.maxHp}`)
      set(bossPhase, copy(language, boss.bossPhase === 2 ? 'phase2' : 'phase1'))
      const weak = boss.weakPointExposed ? copy(language, 'exposed') : boss.weakPointBroken ? copy(language, 'broken') : ''
      const barrier = boss.barrier > 0 ? `${copy(language, 'barrierUp')} ${Math.ceil(boss.barrier)}` : ''
      set(bossWeak, [weak, barrier].filter(Boolean).join(' · '))
      bossWeak.classList.toggle('exposed', boss.weakPointExposed)
    }

    if (tower) {
      const activePairs = activeSynergies(tower, state.towers)
      const links = activePairs.map(key => `${optionLabel(language, synergyNames[key])} · ${optionLabel(language, synergyDescriptions[key])}`)
      const linkedTower = wardenTarget(tower, state.towers)
      if (linkedTower) links.push(`${copy(language, 'linked')} → ${towerName(language, linkedTower.kind)}`)
      const boost = wardenBoost(tower, state.towers)
      if (boost > 1) links.push(`${copy(language, 'linked')} · +${Math.round((boost - 1) * 100)}%`)
      synergy.hidden = !links.length
      set(synergy, links.join('\n'))
      const { kind, level, branch } = tower
      const towerKey = `${kind}-${level}-${branch}`
      const cost = level === 3 ? 0 : upgradeCost(kind, level, branch ?? undefined)
      ui.upgrade.disabled = level === 3 || state.gold < cost || !playing
      const choosing = level === 1
      ui.upgrade.hidden = choosing
      branchPanel.hidden = !choosing
      if (choosing) {
        ui.upgrade.removeAttribute('data-testid')
        legacyUpgrade.dataset.testid = 'upgrade'
      } else {
        legacyUpgrade.removeAttribute('data-testid')
        ui.upgrade.dataset.testid = 'upgrade'
      }
      for (const side of branches) ui.branchButtons[side].disabled = state.gold < cost || !playing
      if (previousTower !== towerKey) {
        previousTower = towerKey
        towerArt.src = art[kind]
        set(towerTitle, towerName(language, kind))
        set(towerRoleLabel, towerRole(language, kind))
        set(towerLevel, `LV ${level}`)
        set(towerSpecialization, branch ? branchName(language, kind, branch) : '')
        set(damage, Number(tower.stats.damage.toFixed(1)))
        set(range, Number(tower.stats.range.toFixed(1)))
        set(rate, (1 / tower.stats.interval).toFixed(2))
        set(desc, towerDesc(language, kind))
        levelBars.forEach((line, index) => line.classList.toggle('filled', index < level))
        for (const side of branches) {
          const button = ui.branchButtons[side]
          const stats = towerStats(kind, 2, side)
          set(button.querySelector('strong')!, branchName(language, kind, side))
          set(button.querySelector('.branch-comparison')!, `${copy(language, 'damageShort')} ${Number(stats.damage.toFixed(1))} · ${copy(language, 'rangeShort')} ${Number(stats.range.toFixed(1))}`)
          set(button.querySelector('.branch-price b')!, cost)
          button.title = branchDescription(language, kind, side)
        }
        const upgradeText = copy(language, 'upgradeLevel').replace('{level}', String(level + 1))
        ui.upgrade.innerHTML = level === 3 ? copy(language, 'topLevel') : `<span>${upgradeText}</span><span>${icon('coin')} ${cost}</span>`
      }
    }

    if (result && previousResult !== state.phase) {
      previousResult = state.phase
      const win = state.phase === 'victory'
      ui.result.classList.toggle('defeat', !win)
      resultEmblem.innerHTML = icon(win ? 'shield' : 'alert')
      set(ui.resultTitle, copy(language, win ? 'victory' : 'defeat'))
      set(resultSummary, copy(language, win ? 'victorySummary' : 'defeatSummary'))
      set(resultTotal, number(state.score.total))
      set(resultWave, state.mode === 'endless' ? state.wave : `${state.wave} / ${WAVES.length}`)
      set(resultKills, state.kills)
      set(resultTime, formatClock(state.elapsed))
      const values = [state.score.kills, state.score.waves, state.score.bosses, state.score.weakPoints, state.score.core]
      scoreRows.forEach((row, index) => set(row, `+${number(values[index])}`))
    }
    if (!result) previousResult = ''
  }

  setLanguage(language)
  return { ui, padButton, update, setLanguage, showTutorial, updateAudioLabels, showFps, showQualityHistory }
}
