import { GameAudio } from './game/audio'
import { getWave, TOWERS } from './game/model'
import type { Action, Difficulty, GameEvent, GameMode, GameState, SkillKind, TowerBranch, TowerKind } from './game/model'
import { FrameQuality, nextQualityMode } from './game/quality'
import type { QualityMode } from './game/quality'
import { createGame, dispatch, serializeGame, step } from './game/simulation'
import { STAGES, type StageId } from './game/stages'
import { loadCodex, loadSavedRun, loadStageRecords, readStorage, recordDiscoveries, recoverDiscoveries, updateBest, writeStorage } from './game/storage'
import { enableOffline } from './pwa'
import { BastionScene } from './render/scene'
import type { SceneHit } from './render/scene'
import { copy, towerName, training, waveLabel } from './ui/copy'
import type { CopyKey, Language } from './ui/copy'
import { difficultyKeys, modeKeys, mountHud, stageKeys, towerKinds } from './ui/hud'
import './style.css'

const saveKey = 'save-v2'
const simulationFrame = 1 / 60
const root = document.querySelector<HTMLElement>('#game')
if (root) startGame(root)

function option<T extends string>(key: string, options: readonly T[], fallback: T): T {
  const saved = readStorage(key) as T
  return options.includes(saved) ? saved : fallback
}

function volume(key: string) {
  const value = Number(readStorage(key, '100'))
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 100
}

function startGame(root: HTMLElement) {
  let language: Language = option('language', ['ko', 'en'], 'ko')
  const hud = mountHud(root, language)
  const { ui } = hud
  const text = (key: CopyKey) => copy(language, key)
  let menuMode: GameMode = option('mode', modeKeys, 'campaign')
  let menuDifficulty: Difficulty = option('difficulty', difficultyKeys, 'normal')
  let menuStage: StageId = option('stage', stageKeys, 'bastion')
  const preferredSpeed = () => Number(option('speed', ['1', '2', '3'], '1')) as 1 | 2 | 3
  function newRun() {
    return createGame({ mode: menuMode, difficulty: menuDifficulty, stage: menuStage, speed: preferredSpeed() })
  }
  let state = newRun()
  const codex = loadCodex()
  const initialSave = loadSavedRun(saveKey)
  let saved = initialSave.status === 'ready'
  let saveDamaged = initialSave.status === 'damaged'
  let stageRecords = loadStageRecords(menuMode, menuDifficulty)
  let best = stageRecords[menuStage]
  let entered = false
  let build: TowerKind | null = null
  let selected: string | null = null
  let ability: SkillKind | null = null
  let noticeUntil = 0
  let flashUntil = 0
  let noticePriority = 0
  let accumulated = 0
  let lastFrame = performance.now()
  let nextHudUpdate = 0
  let nextSave = 0
  let contextLost = false
  let pageFrozen = false
  let keyboardNavigation = false
  let overlay: 'settings' | 'tutorial' | 'codex' | null = null
  let codexFromSettings = false
  let returnFocus: HTMLElement | null = null
  let tutorialStep = 0
  let sound = readStorage('sound', 'on') === 'on'
  let music = readStorage('music', 'on') === 'on'
  let soundVolume = volume('sound-volume')
  let musicVolume = volume('music-volume')
  const quality = new FrameQuality(option<QualityMode>('quality', ['auto', 'high', 'low'], 'auto'),
    navigator.maxTouchPoints > 0 ? 'medium' : 'high')
  let appliedTier = quality.tier
  const audio = new GameAudio({ sound, music, soundVolume, musicVolume })
  const inCombat = () => state.phase === 'wave' || state.phase === 'boss'
  const finished = () => state.phase === 'victory' || state.phase === 'defeat'
  const isSuspended = () => pageFrozen || document.hidden
  const canControl = () => entered && !state.paused && !finished() && !contextLost && !overlay && !isSuspended()
  let scene: BastionScene

  enableOffline(ui.install)
  try {
    scene = new BastionScene(ui.canvas, onSceneClick)
  } catch (error) {
    console.warn('WebGL2 initialization failed', error)
    const layer = document.createElement('section')
    layer.className = 'webgl-error'
    layer.innerHTML = `<div class="panel"><h2>${text('webglError')}</h2><p>${text('webglHelp')}</p></div>`
    root.append(layer)
    return
  }
  scene.setStage(menuStage)
  scene.setFraming('title')
  scene.setQuality(quality.tier)
  audio.setPaused(true)
  syncSettings()

  function showNotice(message: string, priority = 1, seconds = 2) {
    const now = performance.now()
    if (now < noticeUntil && noticePriority > priority) return
    ui.notice.textContent = message
    ui.notice.classList.toggle('urgent', priority >= 3)
    noticePriority = priority
    noticeUntil = now + seconds * 1000
  }

  function refreshBest() {
    if (entered && state.wave > 0) {
      best = updateBest(state.mode, state.difficulty, state.score.total, state.wave, state.stage)
      stageRecords[state.stage] = best
    }
  }

  function saveGame(manual = false) {
    if (!entered || finished() || (!manual && state.wave === 0 && state.towers.length === 0)) return false
    const written = writeStorage(saveKey, serializeGame(state))
    saved ||= written
    refreshBest()
    return written
  }

  function recordPhase() {
    syncAudio()
    refreshBest()
    if (finished()) {
      writeStorage(saveKey, null)
      saved = false
    } else {
      saveGame()
    }
  }

  function consumeEvents(events: readonly GameEvent[], audible: boolean) {
    if (!events.length) return
    scene.handleEvents(events)
    for (const event of events) {
      if (audible) audio.play(event)
      if (event.type === 'wave' && event.wave) {
        const wave = getWave(event.wave, state.mode, state.stage, state.legacyThrough)
        showNotice(`${text('wave')} ${event.wave} · ${waveLabel(language, wave.name, event.wave)}`, 2, 2.7)
      }
      if (event.type === 'coreHit') {
        showNotice(`${text('coreHit')} −${event.value ?? 0}`, 3, 1.65)
        flashUntil = performance.now() + 94
      }
      if (event.type === 'bossAttack') showNotice(text(event.value === 0 ? 'charged' : 'jammed'), 3, 2.4)
      if (event.type === 'bossSpawn') showNotice(text('bossArrival'), 3, 2.8)
      if (event.type === 'bossPhase') showNotice(text('phase2'), 3, 2.3)
      if (event.type === 'weakPoint') showNotice(text('broken'), 3, 2.2)
      if (event.type === 'build') showNotice(text('placed'), 1, 1.3)
      if (event.type === 'upgrade') showNotice(language === 'ko' ? `포탑을 레벨 ${event.value}로 강화했습니다` : `Tower upgraded to level ${event.value}`, 1, 1.5)
    }
  }

  function command(action: Action) {
    const previousPhase = state.phase
    dispatch(state, action)
    recordDiscoveries(codex, state.stage, state.events)
    consumeEvents(state.events, true)
    if (state.phase !== previousPhase) recordPhase()
    else if (state.events.some(event => event.type === 'build' || event.type === 'upgrade')) saveGame()
    updateHud()
  }

  function syncAudio() {
    audio.setPaused(!entered || state.paused || finished() || contextLost || isSuspended() || !!overlay)
    audio.setCombat(inCombat())
  }

  function clearSelection() {
    build = null
    selected = null
    ability = null
  }

  function enter(nextState: GameState) {
    void audio.unlock()
    state = nextState
    state.paused = false
    entered = true
    saveDamaged = false
    clearSelection()
    overlay = null
    accumulated = 0
    lastFrame = performance.now()
    nextSave = lastFrame + 5000
    scene.setStage(state.stage)
    scene.setFraming('game')
    scene.reset()
    syncAudio()
    updateHud()
    if (state.wave === 0) ui.start.focus({ preventScroll: true })
  }

  function continueGame() {
    const result = loadSavedRun(saveKey)
    if (result.status !== 'ready') {
      saved = false
      saveDamaged = result.status === 'damaged'
      updateHud()
      return
    }
    const restored = result.state
    menuMode = restored.mode
    menuDifficulty = restored.difficulty
    menuStage = restored.stage
    writeStorage('speed', String(restored.speed))
    writeStorage('stage', menuStage)
    writeStorage('mode', menuMode)
    writeStorage('difficulty', menuDifficulty)
    stageRecords = loadStageRecords(menuMode, menuDifficulty)
    best = stageRecords[menuStage]
    recoverDiscoveries(codex, restored)
    enter(restored)
  }

  function chooseTower(kind: TowerKind) {
    if (!canControl() || state.gold < TOWERS[kind].cost) return
    build = build === kind ? null : kind
    selected = null
    ability = null
    updateHud()
  }

  function chooseSkill(kind: SkillKind) {
    if (!canControl() || !inCombat() || state.cooldowns[kind] > 0) return
    if (kind === 'stasis') {
      command({ type: 'skill', kind })
      return
    }
    ability = ability === kind ? null : kind
    build = null
    selected = null
    updateHud()
  }

  function activatePad(padId: string) {
    if (!canControl()) return
    const pad = STAGES[state.stage].pads.find((item) => item.id === padId)
    if (!pad) return
    if (ability === 'strike') {
      onSceneClick({ padId, point: pad })
      return
    }
    if (state.towers.some((item) => item.padId === padId)) {
      selected = padId
      build = null
    } else if (build) {
      if (state.gold < TOWERS[build].cost) {
        showNotice(text('notEnough'))
        return
      }
      selected = padId
      const tower = build
      build = null
      command({ type: 'build', kind: tower, padId })
      return
    } else {
      selected = null
      showNotice(text('pickHint'), 1, 1.8)
    }
    updateHud()
  }

  function onSceneClick(hit: SceneHit) {
    if (!canControl()) return
    if (ability === 'strike' && hit.point) {
      ability = null
      command({ type: 'skill', kind: 'strike', position: hit.point })
    } else if (hit.padId) {
      activatePad(hit.padId)
    } else if (selected) {
      selected = null
      updateHud()
    }
  }

  function togglePause() {
    if (!entered || finished() || contextLost || overlay) return
    build = null
    ability = null
    command({ type: 'togglePause' })
    lastFrame = performance.now()
    syncAudio()
    if (!state.paused) ui.pause.focus({ preventScroll: true })
  }

  function restart(toTitle = false) {
    refreshBest()
    const refocus = state.paused || finished()
    clearSelection()
    overlay = null
    entered = !toTitle
    noticeUntil = 0
    flashUntil = 0
    accumulated = 0
    lastFrame = performance.now()
    writeStorage(saveKey, null)
    saved = false
    scene.setFraming(toTitle ? 'title' : 'game')
    scene.reset()
    state = newRun()
    updateHud()
    syncAudio()
    if (toTitle) ui.enter.focus({ preventScroll: true })
    else if (refocus) ui.start.focus({ preventScroll: true })
  }

  function syncSettings() {
    ui.sound.setAttribute('aria-pressed', String(sound))
    ui.music.setAttribute('aria-pressed', String(music))
    const name = `${text('quality')} · ${text(quality.mode)}`
    ui.quality.setAttribute('aria-label', name)
    ui.quality.title = quality.mode === 'auto' ? `${name} (${text(quality.tier)})` : name
    ui.quality.dataset.quality = quality.mode
    ui.quality.dataset.effectiveQuality = quality.tier
    ui.qualitySelect.value = quality.mode
    ui.speedSelect.value = String(state.speed)
    ui.language.value = language
    ui.soundVolume.value = String(soundVolume)
    ui.musicVolume.value = String(musicVolume)
    hud.updateAudioLabels(soundVolume, musicVolume)
    hud.showFps(quality.fps)
    hud.showQualityHistory(quality.history)
  }

  function applyQuality() {
    if (!contextLost && appliedTier !== quality.tier) {
      appliedTier = quality.tier
      scene.setQuality(appliedTier)
    }
    syncSettings()
  }

  function setQuality(mode: QualityMode) {
    quality.setMode(mode)
    applyQuality()
    writeStorage('quality', mode)
    showNotice(`${text('quality')} · ${text(mode)}`, 1, 1.4)
  }

  function toggleSound() {
    void audio.unlock()
    sound = !sound
    audio.setSound(sound)
    writeStorage('sound', sound ? 'on' : 'off')
    syncSettings()
  }
  function toggleMusic() {
    void audio.unlock()
    music = !music
    audio.setMusic(music)
    writeStorage('music', music ? 'on' : 'off')
    syncSettings()
  }

  function openOverlay(kind: 'settings' | 'tutorial' | 'codex') {
    codexFromSettings = kind === 'codex' && overlay === 'settings'
    if (overlay && !codexFromSettings) return
    if (!overlay) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    overlay = kind
    if (kind === 'tutorial') {
      tutorialStep = 0
      hud.showTutorial(tutorialStep)
    }
    ui.settingsStatus.hidden = true
    clearSelection()
    syncAudio()
    updateHud()
    if (kind === 'settings') ui.settingsClose.focus()
    else if (kind === 'codex') ui.codexClose.focus()
    else ui.tutorialNext.focus()
  }

  function closeOverlay() {
    if (!overlay) return
    if (overlay === 'codex' && codexFromSettings) {
      codexFromSettings = false
      overlay = 'settings'
      updateHud()
      ui.settingsCodex.focus()
      return
    }
    overlay = null
    lastFrame = performance.now()
    syncAudio()
    updateHud()
    returnFocus?.focus({ preventScroll: true })
    returnFocus = null
  }

  function settingsStatus(key: CopyKey) {
    ui.settingsStatus.textContent = text(key)
    ui.settingsStatus.hidden = false
  }

  modeKeys.forEach((mode, index) => ui.modeButtons[index].addEventListener('click', () => {
    menuMode = mode
    stageRecords = loadStageRecords(mode, menuDifficulty)
    best = stageRecords[menuStage]
    writeStorage('mode', mode)
    updateHud()
  }))
  difficultyKeys.forEach((difficulty, index) => ui.difficultyButtons[index].addEventListener('click', () => {
    menuDifficulty = difficulty
    stageRecords = loadStageRecords(menuMode, difficulty)
    best = stageRecords[menuStage]
    writeStorage('difficulty', difficulty)
    updateHud()
  }))
  stageKeys.forEach((stage, index) => ui.stageButtons[index].addEventListener('click', () => {
    if (menuStage === stage || entered) return
    menuStage = stage
    writeStorage('stage', stage)
    best = stageRecords[stage]
    state = newRun()
    scene.setStage(stage)
    updateHud()
  }))
  ui.enter.addEventListener('click', () => {
    enter(newRun())
    saveGame(true)
  })
  ui.continueGame.addEventListener('click', continueGame)
  ui.start.addEventListener('click', () => {
    if (!canControl()) return
    void audio.unlock()
    command({ type: 'start' })
  })
  ui.pause.addEventListener('click', togglePause)
  function setSpeed(speed: 1 | 2 | 3) {
    state.speed = speed
    writeStorage('speed', String(speed))
    lastFrame = performance.now()
    saveGame(true)
    updateHud()
  }
  const cycleSpeed = () => setSpeed(state.speed === 3 ? 1 : state.speed === 2 ? 3 : 2)
  ui.speed.addEventListener('click', cycleSpeed)
  ui.speedSelect.addEventListener('change', () => setSpeed(Number(ui.speedSelect.value) as 1 | 2 | 3))
  for (const button of [ui.openCodex, ui.titleCodex, ui.settingsCodex]) button.addEventListener('click', () => openOverlay('codex'))
  ui.codexClose.addEventListener('click', closeOverlay)
  ui.settingsRestart.addEventListener('click', () => restart())
  ui.help.addEventListener('click', () => openOverlay('tutorial'))
  ui.openTutorial.addEventListener('click', () => openOverlay('tutorial'))
  ui.resume.addEventListener('click', togglePause)
  ui.restart.addEventListener('click', () => restart())
  ui.pauseRestart.addEventListener('click', () => restart())
  ui.resultRestart.addEventListener('click', () => restart())
  ui.resultTitleBack.addEventListener('click', () => restart(true))
  ui.sound.addEventListener('click', toggleSound)
  ui.music.addEventListener('click', toggleMusic)
  ui.quality.addEventListener('click', () => setQuality(nextQualityMode(quality.mode)))
  ui.qualitySelect.addEventListener('change', () => setQuality(ui.qualitySelect.value as QualityMode))

  for (const button of [ui.settings, ui.titleSettings, ui.pauseSettings]) button.addEventListener('click', () => openOverlay('settings'))
  ui.settingsClose.addEventListener('click', closeOverlay)
  ui.soundVolume.addEventListener('input', () => {
    soundVolume = ui.soundVolume.valueAsNumber
    void audio.unlock()
    audio.setSoundVolume(soundVolume)
    writeStorage('sound-volume', String(soundVolume))
    hud.updateAudioLabels(soundVolume, musicVolume)
  })
  ui.musicVolume.addEventListener('input', () => {
    musicVolume = ui.musicVolume.valueAsNumber
    void audio.unlock()
    audio.setMusicVolume(musicVolume)
    writeStorage('music-volume', String(musicVolume))
    hud.updateAudioLabels(soundVolume, musicVolume)
  })
  ui.language.addEventListener('change', () => {
    language = ui.language.value as Language
    writeStorage('language', language)
    hud.setLanguage(language)
    ui.settingsStatus.hidden = true
    syncSettings()
    updateHud()
  })
  ui.save.addEventListener('click', () => settingsStatus(saveGame(true) ? 'saved' : 'saveFailed'))
  ui.resetSave.addEventListener('click', () => {
    if (writeStorage(saveKey, null)) {
      saved = false
      updateHud()
      settingsStatus('saveCleared')
    } else settingsStatus('saveFailed')
  })
  ui.tutorialNext.addEventListener('click', () => {
    if (tutorialStep === training.length - 1) closeOverlay()
    else hud.showTutorial(++tutorialStep)
  })
  ui.tutorialSkip.addEventListener('click', closeOverlay)
  ui.close.addEventListener('click', () => {
    if (selected) hud.padButton(selected)?.focus({ preventScroll: true })
    selected = null
    updateHud()
  })
  const upgrade = (branch?: TowerBranch) => {
    if (selected && canControl()) command({ type: 'upgrade', padId: selected, branch })
  }
  ui.upgrade.addEventListener('click', () => upgrade())
  ui.branchButtons.power.addEventListener('click', () => upgrade('power'))
  ui.branchButtons.control.addEventListener('click', () => upgrade('control'))
  towerKinds.forEach((kind, index) => ui.buildButtons[index].addEventListener('click', () => chooseTower(kind)))
  for (const button of ui.padButtons) {
    button.addEventListener('click', () => {
      const padId = button.dataset.pad
      if (padId) activatePad(padId)
    })
  }
  for (const kind of ['strike', 'stasis'] as const) ui.skillButtons[kind].addEventListener('click', () => chooseSkill(kind))

  function trapDialogTab(event: KeyboardEvent) {
    if (event.key !== 'Tab') return
    const dialog = overlay === 'codex' ? ui.codexOverlay : overlay === 'tutorial' ? ui.tutorial : overlay === 'settings' ? ui.settingsOverlay
      : finished() ? ui.result : state.paused ? ui.pauseOverlay : null
    if (!dialog) return
    const elements = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input, select')].filter(item => item.getClientRects().length > 0)
    const first = elements[0]
    const last = elements.at(-1)
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault()
      const destination = event.shiftKey ? last : first
      destination?.focus()
    }
  }

  document.addEventListener('pointerdown', () => { keyboardNavigation = false })
  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
    if (contextLost) return
    if (event.key === 'Tab') keyboardNavigation = true
    trapDialogTab(event)
    const key = event.key.toLowerCase()
    if (key === 'escape' && overlay) {
      event.preventDefault()
      closeOverlay()
      return
    }
    if (key === 'c' && (!overlay || overlay === 'codex')) {
      if (overlay) closeOverlay()
      else openOverlay('codex')
      return
    }
    if (!entered) return
    if (key === 'escape') {
      event.preventDefault()
      if (ability || build) {
        ability = null
        build = null
        updateHud()
      } else togglePause()
    }
    if (!canControl()) return
    const activatingFocusedButton = keyboardNavigation && event.target instanceof HTMLButtonElement && event.target !== ui.start
    if (key === ' ' && !activatingFocusedButton) {
      event.preventDefault()
      ui.start.click()
    }
    if (key === 'q') chooseSkill('strike')
    if (key === 'e') chooseSkill('stasis')
    if (key === 'x') cycleSpeed()
    if (key === 'm') toggleSound()
    if (key === 'b') toggleMusic()
    const kind = towerKinds[Number(key) - 1]
    if (kind) chooseTower(kind)
  })

  function resetFrameClock() {
    lastFrame = performance.now()
    accumulated = 0
    quality.resetWindow()
  }

  function lifecycleChanged() {
    resetFrameClock()
    if (isSuspended()) saveGame()
    syncAudio()
  }

  document.addEventListener('visibilitychange', lifecycleChanged)
  document.addEventListener('freeze', () => {
    pageFrozen = true
    lifecycleChanged()
  })
  document.addEventListener('resume', () => {
    pageFrozen = false
    lifecycleChanged()
  })
  window.addEventListener('pageshow', resetFrameClock)
  window.addEventListener('pagehide', () => { saveGame() })
  ui.canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    contextLost = true
    resetFrameClock()
    saveGame()
    ui.graphicsPending.hidden = false
    ui.graphicsFailed.hidden = true
    ui.graphicsRecovery.hidden = false
    syncAudio()
    updateHud()
  })
  ui.canvas.addEventListener('webglcontextrestored', () => {
    if (!scene.recoverContext()) {
      ui.graphicsPending.hidden = true
      ui.graphicsFailed.hidden = false
      return
    }
    contextLost = false
    resetFrameClock()
    applyQuality()
    ui.graphicsRecovery.hidden = true
    syncAudio()
    updateHud()
    noticeUntil = 0
    showNotice(text('restored'), 2, 1.8)
  })

  function updateHud() {
    if (!inCombat()) ability = null
    hud.update(state, { entered, build, selected, ability, overlay, menuMode, menuDifficulty, menuStage, stageRecords, codex, best, saved, saveDamaged, contextLost })
    ui.speedSelect.value = String(state.speed)
    ui.pads.classList.toggle('placing', build !== null)
    ui.pads.classList.toggle('targeting', ability === 'strike')
  }

  function positionPads() {
    if (ui.pads.hidden) return
    const bounds = root.getBoundingClientRect()
    for (const [index, pad] of STAGES[state.stage].pads.entries()) {
      const location = scene.projectPad(pad.id)
      const button = hud.padButton(pad.id)
      if (!button) continue
      const occupied = state.towers.find((tower) => tower.padId === pad.id)
      const name = `${text('pad')} ${index + 1}`
      const label = occupied ? `${towerName(language, occupied.kind)} · ${name}` : name
      if (button.getAttribute('aria-label') !== label) {
        button.setAttribute('aria-label', label)
        button.title = label
      }
      button.hidden = !location?.visible
      button.classList.toggle('occupied', Boolean(occupied))
      button.classList.toggle('selected', selected === pad.id)
      if (location?.visible) {
        const x = `${(location.x - bounds.left).toFixed(1)}px`
        const y = `${(location.y - bounds.top).toFixed(1)}px`
        if (button.style.getPropertyValue('--x') !== x) button.style.setProperty('--x', x)
        if (button.style.getPropertyValue('--y') !== y) button.style.setProperty('--y', y)
      }
    }
  }

  function advance(seconds: number, audible: boolean) {
    const previousPhase = state.phase
    step(state, seconds)
    recordDiscoveries(codex, state.stage, state.events)
    consumeEvents(audible ? state.events : state.events.slice(-60), audible)
    if (state.phase !== previousPhase) recordPhase()
    else if (!audible) refreshBest()
  }

  function frame(now: number) {
    requestAnimationFrame(frame)
    const milliseconds = Math.max(0, now - lastFrame)
    const elapsed = milliseconds / 1000
    lastFrame = now
    if (isSuspended() || contextLost) return
    const beforeFps = quality.fps
    quality.sample(milliseconds)
    if (quality.fps !== beforeFps || quality.tier !== appliedTier) applyQuality()
    if (canControl() && state.wave > 0) {
      accumulated += elapsed * state.speed
      const ticks = Math.floor(accumulated / simulationFrame)
      accumulated -= ticks * simulationFrame
      for (let tick = 0; tick < ticks && !finished(); tick++) advance(simulationFrame, true)
    }
    if (now >= nextSave && canControl()) {
      saveGame()
      nextSave = now + 5000
    }
    if (now >= nextHudUpdate) {
      updateHud()
      nextHudUpdate = now + 80
    }
    ui.notice.hidden = now >= noticeUntil || !entered || finished() || state.paused || !!overlay
    ui.flash.classList.toggle('active', now < flashUntil)
    scene.render(state, overlay && entered ? 0 : elapsed, selected, build, ability)
    positionPads()
  }

  updateHud()
  scene.render(state, 0, selected, build, ability)
  requestAnimationFrame(frame)

  if (import.meta.env.MODE === 'e2e') {
    Object.assign(window, {
      __BASTION_TEST__: {
        snapshot: () => ({
          phase: state.phase, paused: state.paused, wave: state.wave, gold: state.gold,
          mode: state.mode, difficulty: state.difficulty, stage: state.stage, speed: state.speed,
          routes: STAGES[state.stage].paths.length, pads: STAGES[state.stage].pads.length, score: { ...state.score }, best: { ...best },
          coreHp: state.coreHp, coreMaxHp: state.coreMaxHp, kills: state.kills, remaining: state.remaining,
          elapsed: state.elapsed, countdown: state.countdown, waveElapsed: state.waveElapsed, enemyCount: state.enemies.length,
          quality: quality.mode, effectiveQuality: quality.tier, fps: quality.fps, metrics: scene.getMetrics(),
          contextLost, visibility: document.visibilityState, lifecycleSuspended: isSuspended(), qualityLog: [...quality.history],
          enemies: state.enemies.map(({ id, kind, hp, x, z, bossPhase, weakPointExposed }) => ({ id, kind, hp, x, z, bossPhase, weakPointExposed })),
          towers: state.towers.map(({ padId, kind, level, branch }) => ({ padId, kind, level, branch })),
        }),
        projectPad: (id: string) => scene.projectPad(id),
        samplePixels: () => scene.samplePixels(),
        loseContext: () => scene.loseContext(),
        restoreContext: () => scene.restoreContext(),
        sampleFrameTimes: (samples: number[]) => {
          quality.resetWindow()
          for (const sample of samples) quality.sample(sample, 'test-input')
          applyQuality()
          if (!contextLost) scene.render(state, 0, selected, build, ability)
        },
        advance: (seconds: number) => {
          if (canControl()) advance(seconds, false)
          updateHud()
          if (!contextLost && !isSuspended()) scene.render(state, 0, selected, build, ability)
          positionPads()
        },
      },
    })
  }
}
