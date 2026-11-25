import type { Difficulty, GameMode, SkillKind, TowerBranch, TowerKind } from '../game/model'
import { SKILLS, TOWERS, TOWER_BRANCHES } from '../game/model'

export type Language = 'ko' | 'en'

const ui = {
  battlefield: ['에테르 요새 3D 전장', 'Aether Bastion battlefield'],
  wave: ['웨이브', 'Wave'], remaining: ['남은 적', 'Enemies'], gold: ['골드', 'Gold'],
  health: ['코어 내구도', 'Core integrity'], settings: ['설정', 'Settings'],
  sound: ['효과음', 'Sound effects'], music: ['배경 음악', 'Music'], quality: ['그래픽 품질', 'Graphics quality'],
  auto: ['자동', 'Auto'], high: ['높음', 'High'], medium: ['중간', 'Medium'], low: ['낮음', 'Low'],
  pause: ['일시정지', 'Paused'], restart: ['작전 재시작', 'Restart operation'],
  boss: ['균열의 군주', 'The Rift Lord'], bossHealth: ['균열의 군주 체력', 'Rift Lord health'],
  phase1: ['1단계 · 교란', 'Ⅰ · Disruption'], phase2: ['2단계 · 폭주', 'Ⅱ · Frenzy'],
  exposed: ['약점 노출 · 폭격 조준', 'Weak point exposed'], broken: ['약점 파괴', 'Weak point broken'],
  mission: ['작전 상황', 'Operation'], preparation: ['배치 준비', 'Prepare defenses'],
  arrange: ['포탑을 설치한 뒤 웨이브를 시작하세요.', 'Build towers, then launch the wave.'],
  reinforce: ['침공로를 감시하고 방어선을 강화하세요.', 'Watch each route and reinforce the line.'],
  bossObjective: ['충격파 충전 중 노출된 약점을 폭격하세요.', 'Strike the exposed weak point during the pulse charge.'],
  resupply: ['재정비', 'Rearm'], fightBoss: ['보스 교전', 'Boss engagement'], progress: ['현재 웨이브 진행', 'Current wave progress'],
  inspect: ['포탑 제어', 'Tower control'], upgradePanel: ['타워 강화', 'Tower upgrade'],
  closeInspector: ['강화 패널 닫기', 'Close tower panel'], damage: ['공격력', 'Damage'], range: ['사거리', 'Range'],
  rate: ['초당 공격', 'Attacks/sec'], branch: ['강화 분기 선택', 'Choose a specialization'],
  damageShort: ['피해', 'DMG'], rangeShort: ['범위', 'RNG'], topLevel: ['최대 레벨 도달', 'Maximum level'],
  strikeAim: ['폭격 위치를 선택하세요', 'Choose a strike point'], ready: ['준비', 'Ready'], aiming: ['조준 중', 'Aiming'],
  structures: ['방어 시설', 'Defenses'], selectPad: ['점멸하는 지점을 클릭', 'Pick a highlighted site'],
  chooseTower: ['포탑 선택 후 지점을 클릭', 'Choose a tower, then a site'],
  support: ['전술 지원', 'Tactical support'], help: ['조작 도움말', 'Control guide'],
  startWave: ['웨이브 시작', 'Start wave'], waveRunning: ['웨이브 진행 중', 'Wave in progress'], nextWave: ['다음 웨이브', 'Next wave'],
  tagline: ['세 갈래 침공로에서 에테르 코어를 지켜라.', 'Hold three invasion routes. Keep the Aether Core alive.'],
  enter: ['방어 진지로', 'Deploy'], continue: ['저장한 작전 이어하기', 'Continue operation'], record: ['최고 기록', 'Personal best'],
  gameMode: ['작전 모드', 'Operation mode'], difficulty: ['난이도', 'Difficulty'],
  rotate: ['드래그로 시점 회전', 'Drag to orbit'], zoom: ['휠·핀치로 확대·축소', 'Wheel or pinch to zoom'],
  pickTower: ['포탑 선택', 'Select tower'], resume: ['계속하기', 'Resume'], fullRestart: ['처음부터 재시작', 'Restart from wave one'],
  score: ['작전 점수', 'Operation score'], points: ['점', 'pts'], reached: ['진행 웨이브', 'Wave reached'],
  kills: ['처치 수', 'Eliminations'], time: ['작전 시간', 'Time'], waveScore: ['웨이브 방어', 'Waves defended'],
  bossScore: ['보스 격파', 'Bosses defeated'], weakScore: ['약점 파괴', 'Weak points'], coreScore: ['코어 보존', 'Core integrity'],
  victory: ['요새 방어 성공', 'Bastion defended'], defeat: ['방어 실패', 'Defense failed'],
  victorySummary: ['균열의 군주를 쓰러뜨리고 에테르 코어를 지켰습니다.', 'The Rift Lord has fallen. The Aether Core is safe.'],
  defeatSummary: ['에테르 코어가 무너졌습니다.', 'The Aether Core has fallen.'],
  retry: ['다시 방어하기', 'Deploy again'], backTitle: ['타이틀로 돌아가기', 'Return to title'],
  close: ['닫기', 'Close'], soundVolume: ['효과음 음량', 'Sound effect volume'], musicVolume: ['배경 음악 음량', 'Music volume'],
  language: ['표시 언어', 'Language'], save: ['지금 저장', 'Save now'], resetSave: ['저장한 작전 지우기', 'Clear saved operation'],
  saved: ['작전을 저장했습니다.', 'Operation saved.'], saveFailed: ['이 브라우저에서 저장할 수 없습니다.', 'Storage is unavailable in this browser.'],
  saveCleared: ['저장한 작전을 지웠습니다.', 'Saved operation cleared.'], install: ['오프라인 설치', 'Install for offline play'],
  saveDamaged: ['손상된 저장 데이터를 건너뛰었습니다. 새 작전을 시작할 수 있습니다.', 'The saved operation was damaged. You can start a new one.'],
  tutorial: ['훈련', 'Training'], skip: ['훈련 건너뛰기', 'Skip training'], next: ['다음', 'Next'], finish: ['훈련 마치기', 'Finish training'],
  pad: ['건설 지점', 'Build site'], notEnough: ['골드가 부족합니다', 'Not enough gold'],
  pickHint: ['아래에서 설치할 포탑을 먼저 선택하세요', 'Select a tower from the dock first'],
  coreHit: ['코어 피격', 'Core hit'], charged: ['군주가 교란 파동을 충전 중입니다', 'The Rift Lord is charging a pulse'],
  jammed: ['교란 파동 · 범위 내 포탑 일시 정지', 'Disruption pulse · nearby towers jammed'],
  placed: ['포탑 배치 완료', 'Tower placed'], bossArrival: ['균열의 군주 등장', 'The Rift Lord has arrived'],
  lost: ['그래픽 연결 복구 중', 'Restoring the graphics connection'], restored: ['그래픽 연결 복구 완료', 'Graphics connection restored'],
  recoveryPaused: ['복구가 끝날 때까지 작전이 멈춥니다.', 'The operation is paused while graphics recover.'],
  recoveryFailed: ['그래픽을 복구할 수 없습니다. 페이지를 새로고침해 저장한 작전을 이어가세요.', 'Graphics recovery failed. Reload the page to continue the saved operation.'],
  qualityHistory: ['품질 변경 기록', 'Quality history'],
  qualityNoEvents: ['이 세션에서 기록된 품질 변경이 없습니다.', 'There are no quality changes recorded in this session.'],
  qualitySlow: ['느린 프레임', 'Slow frames'], qualityStable: ['안정된 프레임', 'Stable frames'],
  qualityManual: ['설정 변경', 'Preference changed'], qualityTest: ['시험 입력', 'Test input'],
  webglError: ['3D 전장을 열 수 없습니다', 'Cannot open the 3D battlefield'],
  webglHelp: ['WebGL 2와 하드웨어 가속을 사용할 수 있는 브라우저에서 다시 시작하세요.', 'Restart on a browser with WebGL 2 and hardware acceleration.'],
} as const

export type CopyKey = keyof typeof ui

export function copy(language: Language, key: CopyKey): string {
  return ui[key][language === 'ko' ? 0 : 1]
}

export function seconds(language: Language, value: number) {
  return `${Math.ceil(value)}${language === 'ko' ? '초' : 's'}`
}

export const modes: Record<GameMode, [string, string]> = { campaign: ['캠페인', 'Campaign'], endless: ['무한', 'Endless'] }
export const difficulties: Record<Difficulty, [string, string]> = { easy: ['쉬움', 'Easy'], normal: ['보통', 'Normal'], hell: ['지옥', 'Hell'] }

export function optionLabel(language: Language, values: readonly [string, string]) {
  return values[language === 'ko' ? 0 : 1]
}

const names: Record<TowerKind, string> = { vulcan: 'Vulcan', frost: 'Frost Spire', sunburst: 'Sunburst', arc: 'Arc Coil', rail: 'Railgun' }
const roles: Record<TowerKind, [string, string]> = {
  vulcan: ['연사 포탑', 'Rapid fire'], frost: ['감속 포탑', 'Slow'], sunburst: ['범위 포탑', 'Area damage'],
  arc: ['연쇄 전류', 'Chain lightning'], rail: ['관통 저격', 'Armor pierce'],
}
const descriptions: Record<TowerKind, string> = {
  vulcan: 'Rapid straight shots suppress the lead enemy.',
  frost: 'Homing rounds slow their target.',
  sunburst: 'Explosive rounds strike enemies around the impact.',
  arc: 'Electric arcs leap between nearby enemies.',
  rail: 'A long-range shot cuts through armor and lines of enemies.',
}
export const towerName = (language: Language, kind: TowerKind) => language === 'ko' ? TOWERS[kind].name : names[kind]
export const towerRole = (language: Language, kind: TowerKind) => optionLabel(language, roles[kind])
export const towerDesc = (language: Language, kind: TowerKind) => language === 'ko' ? TOWERS[kind].description : descriptions[kind]

const skillEnglish = {
  strike: ['Orbital Strike', 'Deal 170 damage in a radius of 11.5. Aim directly at the boss weak point to break it.'],
  stasis: ['Time Warp', 'Slow every enemy for seven seconds.'],
} as const
export const skillName = (language: Language, kind: SkillKind) => language === 'ko' ? SKILLS[kind].name : skillEnglish[kind][0]
export const skillDesc = (language: Language, kind: SkillKind) => language === 'ko' ? SKILLS[kind].description : skillEnglish[kind][1]

const englishBranches: Record<TowerKind, Record<TowerBranch, string>> = {
  vulcan: { power: 'Hot Barrel', control: 'Suppressive Fire' },
  frost: { power: 'Ice Shard', control: 'Deep Freeze' },
  sunburst: { power: 'Solar Flare', control: 'Gravity Well' },
  arc: { power: 'Overload', control: 'Chain Relay' },
  rail: { power: 'Sabot Round', control: 'Long Watch' },
}
export function branchName(language: Language, kind: TowerKind, branch: TowerBranch) {
  return language === 'ko' ? TOWER_BRANCHES[kind][branch].name : englishBranches[kind][branch]
}

export function waveLabel(language: Language, name: string, wave: number) {
  if (language === 'ko') return name
  if (wave > 5) return `Rift ${wave}`
  return ['Incursion', 'Armored Advance', 'Airborne Siege', 'Rift Surge', 'The Rift Lord'][wave - 1] ?? 'Rift'
}

export const training = [
  {
    icon: 'coin',
    title: ['포탑으로 길을 막으세요', 'Build across the routes'],
    body: ['하단 포탑 카드에서 1–5번 시설을 고르고, 전장의 마름모 건설 지점을 누르세요. 공격 범위가 서로 겹치면 세 경로를 지키기 쉽습니다.', 'Choose a tower with 1–5 or the dock, then tap a diamond on the field. Overlapping ranges help cover all three routes.'],
  },
  {
    icon: 'target',
    title: ['전투 중 전술에 개입하세요', 'Use tactical support'],
    body: ['웨이브 시작을 누르세요. Q와 지면 클릭으로 궤도 폭격을 발사하고, E로 적의 이동을 늦추세요. 처치 골드로 포탑을 보강할 수 있습니다.', 'Launch a wave. Press Q and select the ground for Orbital Strike. Press E to slow enemies and spend bounty gold on your defenses.'],
  },
  {
    icon: 'shield',
    title: ['분기를 선택하고 약점을 노리세요', 'Specialize and target weak points'],
    body: ['설치한 포탑을 눌러 레벨 2 강화 분기를 선택하세요. 군주가 충격파를 충전할 때 붉게 드러난 약점에 궤도 폭격을 맞히면 파동을 끊을 수 있습니다.', 'Select a built tower to specialize it at level 2. When the Rift Lord charges its pulse, land Orbital Strike on the exposed red weak point to interrupt it.'],
  },
] as const
