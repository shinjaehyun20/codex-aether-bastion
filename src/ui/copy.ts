import type { Difficulty, EnemyKind, GameMode, SkillKind, TowerBranch, TowerKind } from '../game/model'
import type { StageId } from '../game/stages'
import { SYNERGIES, type SynergyId } from '../game/synergies'
import { SKILLS, TOWERS, TOWER_BRANCHES } from '../game/model'

export type Language = 'ko' | 'en'

const ui = {
  stages: ['전장', 'Battlefields'], towers: ['타워', 'Towers'], enemies: ['적', 'Enemies'],
  stageSelect: ['전장 선택', 'Choose a battlefield'], cleared: ['방어 완료', 'Cleared'],
  uncleared: ['미클리어', 'Uncleared'], noRecord: ['기록 없음', 'Unplayed'],
  speed: ['전투 배속', 'Battle speed'], codex: ['작전 도감', 'Field codex'],
  nextIntel: ['다음 웨이브 정찰', 'Next wave intel'], threat: ['예상 위협도', 'Threat estimate'],
  threatBase: ['보통 난이도 첫 웨이브 대비 초당 적 체력입니다.', 'Enemy health per second relative to wave one on Normal.'],
  bossPresent: ['보스 출현', 'Boss incoming'], noBoss: ['일반 웨이브', 'Standard wave'],
  midBoss: ['균열 파수장', 'Rift Warden'], primeBoss: ['강화 균열의 군주', 'Ascendant Rift Lord'],
  barrierUp: ['보호막 가동', 'Barrier active'],
  synergy: ['인접 시너지', 'Adjacent synergy'], linked: ['워든 강화', 'Warden link'],
  relayNearest: ['사거리 안에서 가장 가까운 포탑 한 기를 강화합니다.', 'Links the nearest allied tower in range.'],
  relayReceives: ['워든의 가장 가까운 아군이면 공격력이 증가합니다.', 'Receives a damage boost as a Warden’s nearest ally.'],
  upgradeLevel: ['레벨 {level}로 강화', 'Upgrade to level {level}'],
  unlocked: ['기록됨', 'Catalogued'], locked: ['미해금', 'Undiscovered'],
  unlockTower: ['이 타워를 건설하면 전술 수치가 공개됩니다.', 'Build this tower to reveal its specifications.'],
  unlockEnemy: ['이 적을 처치하면 전투 수치가 공개됩니다.', 'Defeat this enemy to reveal its combat profile.'],
  unlockStage: ['이 전장의 캠페인을 클리어하면 전장 수치가 공개됩니다.', 'Clear this campaign to reveal its field report.'],
  builtOnce: ['건설 기록', 'Built'], defeatedOnce: ['처치 기록', 'Defeated'], securedOnce: ['캠페인 방어 완료', 'Campaign cleared'],
  integrity: ['체력', 'Health'], armor: ['방어율', 'Armor'], moveSpeed: ['이동 속도', 'Move speed'],
  routes: ['침공로', 'Routes'], sites: ['건설 지점', 'Sites'], campaignWaves: ['캠페인 웨이브', 'Waves'],
  cost: ['건설 비용', 'Build cost'], entries: ['해금', 'discovered'], battlefield: ['에테르 요새 3D 전장', 'Aether Bastion battlefield'],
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
  tagline: ['진지를 선택하고 에테르 코어를 방어하세요.', 'Choose a battlefield and defend the Aether Core.'],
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
  upgraded: ['포탑을 레벨 {level}로 강화했습니다', 'Tower upgraded to level {level}'],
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

const names: Record<TowerKind, readonly [string, string]> = {
  vulcan: [TOWERS.vulcan.name, 'Vulcan'], frost: [TOWERS.frost.name, 'Frost Spire'],
  sunburst: [TOWERS.sunburst.name, 'Sunburst'], arc: [TOWERS.arc.name, 'Arc Coil'],
  rail: [TOWERS.rail.name, 'Railgun'], prism: [TOWERS.prism.name, 'Prism'], warden: [TOWERS.warden.name, 'Warden'],
}
const roles: Record<TowerKind, [string, string]> = {
  vulcan: ['연사 포탑', 'Rapid fire'], frost: ['감속 포탑', 'Slow'], sunburst: ['범위 포탑', 'Area damage'],
  arc: ['연쇄 전류', 'Chain lightning'], rail: ['관통 저격', 'Armor pierce'],
  prism: ['관통 광선', 'Piercing beam'], warden: ['증폭 오라', 'Support aura'],
}
const descriptions: Record<TowerKind, readonly [string, string]> = {
  vulcan: [TOWERS.vulcan.description, 'Rapid straight shots suppress the lead enemy.'],
  frost: [TOWERS.frost.description, 'Homing rounds slow their target.'],
  sunburst: [TOWERS.sunburst.description, 'Explosive rounds strike enemies around the impact.'],
  arc: [TOWERS.arc.description, 'Electric arcs leap between nearby enemies.'],
  rail: [TOWERS.rail.description, 'A long-range shot cuts through armor and lines of enemies.'],
  prism: [TOWERS.prism.description, 'A long-range beam pierces enemies along a straight line.'],
  warden: [TOWERS.warden.description, 'Its pulse slows nearby enemies while its relay boosts the nearest allied tower.'],
}
export const towerName = (language: Language, kind: TowerKind) => optionLabel(language, names[kind])
export const towerRole = (language: Language, kind: TowerKind) => optionLabel(language, roles[kind])
export const towerDesc = (language: Language, kind: TowerKind) => optionLabel(language, descriptions[kind])

const skillEnglish = {
  strike: ['Orbital Strike', 'Deal 170 damage in a radius of 11.5. Aim directly at the boss weak point to break it.'],
  stasis: ['Time Warp', 'Slow every enemy for seven seconds.'],
} as const
export const skillName = (language: Language, kind: SkillKind) => language === 'ko' ? SKILLS[kind].name : skillEnglish[kind][0]
export const skillDesc = (language: Language, kind: SkillKind) => language === 'ko' ? SKILLS[kind].description : skillEnglish[kind][1]

const branchLabels: Record<TowerKind, Record<TowerBranch, readonly [string, string]>> = {
  vulcan: { power: [TOWER_BRANCHES.vulcan.power.name, 'Hot Barrel'], control: [TOWER_BRANCHES.vulcan.control.name, 'Suppressive Fire'] },
  frost: { power: [TOWER_BRANCHES.frost.power.name, 'Ice Shard'], control: [TOWER_BRANCHES.frost.control.name, 'Deep Freeze'] },
  sunburst: { power: [TOWER_BRANCHES.sunburst.power.name, 'Solar Flare'], control: [TOWER_BRANCHES.sunburst.control.name, 'Gravity Well'] },
  arc: { power: [TOWER_BRANCHES.arc.power.name, 'Overload'], control: [TOWER_BRANCHES.arc.control.name, 'Chain Relay'] },
  rail: { power: [TOWER_BRANCHES.rail.power.name, 'Sabot Round'], control: [TOWER_BRANCHES.rail.control.name, 'Long Watch'] },
  prism: { power: [TOWER_BRANCHES.prism.power.name, 'Focus'], control: [TOWER_BRANCHES.prism.control.name, 'Refraction'] }, warden: { power: [TOWER_BRANCHES.warden.power.name, 'Amplifier'], control: [TOWER_BRANCHES.warden.control.name, 'Interdiction'] },
}
export function branchName(language: Language, kind: TowerKind, branch: TowerBranch) {
  return optionLabel(language, branchLabels[kind][branch])
}

const branchEffects: Record<TowerKind, Record<TowerBranch, readonly [string, string]>> = {
  vulcan: {
    power: [TOWER_BRANCHES.vulcan.power.description, 'Higher damage and armor penetration.'],
    control: [TOWER_BRANCHES.vulcan.control.description, 'Faster reload and longer range.'],
  },
  frost: {
    power: [TOWER_BRANCHES.frost.power.description, 'Higher homing-round damage and armor penetration.'],
    control: [TOWER_BRANCHES.frost.control.description, 'A stronger, longer-lasting slow.'],
  },
  sunburst: {
    power: [TOWER_BRANCHES.sunburst.power.description, 'Higher blast damage and armor penetration.'],
    control: [TOWER_BRANCHES.sunburst.control.description, 'A wider blast slows enemies on impact.'],
  },
  arc: {
    power: [TOWER_BRANCHES.arc.power.description, 'More damage and one additional chain target.'],
    control: [TOWER_BRANCHES.arc.control.description, 'Longer chain jumps slow each target.'],
  },
  rail: {
    power: [TOWER_BRANCHES.rail.power.description, 'Higher shot damage and armor penetration.'],
    control: [TOWER_BRANCHES.rail.control.description, 'Faster reload and longer range.'],
  },
  prism: {
    power: [TOWER_BRANCHES.prism.power.description, 'Higher beam damage and armor penetration.'],
    control: [TOWER_BRANCHES.prism.control.description, 'A wider beam strikes enemies advancing abreast.'],
  },
  warden: {
    power: [TOWER_BRANCHES.warden.power.description, 'Stronger damage amplification for the linked tower.'],
    control: [TOWER_BRANCHES.warden.control.description, 'The pulse slows enemies harder and for longer.'],
  },
}
export function branchDescription(language: Language, kind: TowerKind, branch: TowerBranch) {
  return optionLabel(language, branchEffects[kind][branch])
}

const waveTitles = [
  ['침투', 'Incursion'], ['중장 돌파', 'Armored Advance'], ['공중 포위', 'Airborne Siege'],
  ['균열 폭주', 'Rift Surge'], ['균열의 군주', 'The Rift Lord'], ['방벽 행군', 'Shield March'],
  ['수복 대열', 'Repair Column'], ['도약 공습', 'Phase Raid'], ['협곡 정찰대', 'Canyon Patrol'],
  ['교차로 매복', 'Crossroads Ambush'], ['외곽 진입', 'Outer Approach'], ['링 전환', 'Ring Transfer'],
  ['내환 돌입', 'Inner Breach'], ['강화된 균열의 군주', 'Ascendant Rift Lord'],
  ['군주의 귀환', 'Return of the Lord'], ['기나긴 침공', 'Endless Incursion'],
] as const
export function waveLabel(language: Language, name: string, wave: number) {
  const title = waveTitles.find(pair => pair[0] === name)
  return title ? optionLabel(language, title) : language === 'ko' ? name : `${copy(language, 'wave')} ${wave}`
}

export const training = [
  {
    icon: 'coin',
    title: ['포탑으로 길을 막으세요', 'Build across the routes'],
    body: ['하단 포탑 카드에서 1–7번 시설을 고르고, 전장의 마름모 건설 지점을 누르세요. 공격 범위가 서로 겹치면 세 경로를 지키기 쉽습니다.', 'Choose a tower with 1–7 or the dock, then tap a diamond on the field. Overlapping ranges help cover all three routes.'],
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

export const stageNames = {
  bastion: ['에테르 요새', 'Bastion'], canyon: ['협곡 교차 방어선', 'Canyon Crossfire'],
  multiring: ['다층 링 코어', 'Multiring Core'],
} as const satisfies Record<StageId, readonly [string, string]>

export const stageDescriptions = {
  bastion: ['세 갈래 침공로가 코어에서 만납니다. 안쪽 지점의 사거리를 겹쳐 세 방향을 방어하세요.', 'Three approaches converge at the core. Overlap the ranges of inner towers to cover all three.'],
  canyon: ['암벽 너머로는 조준할 수 없습니다. 균열을 지나는 적이 가속하므로 교차로 양쪽에 화력을 나누세요.', 'Rock walls block targeting. Cover both sides of the junction to catch enemies accelerating through the rift.'],
  multiring: ['세 겹의 링을 잇는 관문에서 적이 느려집니다. 외곽부터 안쪽까지 건설 지점은 5곳, 4곳, 3곳입니다.', 'Transfer gates slow enemies between the three rings. The outer, middle and inner rings have five, four and three build sites.'],
} as const satisfies Record<StageId, readonly [string, string]>

export const enemyNames = {
  runner: ['균열 추적자', 'Rift Runner'], bruiser: ['철갑 파쇄자', 'Iron Bruiser'],
  wraith: ['그림자 비행체', 'Wraith'], boss: ['균열의 군주', 'Rift Lord'],
  aegis: ['이지스', 'Aegis'], mender: ['멘더', 'Mender'], phaser: ['페이저', 'Phaser'],
} as const satisfies Record<EnemyKind, readonly [string, string]>

export const enemyDescriptions = {
  runner: ['빠른 선두 주자입니다. 굽은 길 앞에 연사 포탑을 배치하세요.', 'A fast scout. Position rapid-fire towers ahead of bends.'],
  bruiser: ['두꺼운 장갑이 탄환을 막습니다. 관통력이 높은 포격을 집중하세요.', 'Heavy plating absorbs small-arms fire. Concentrate armor-piercing shots.'],
  wraith: ['공중에서 진입로를 따라 빠르게 접근합니다. 감속으로 노출 시간을 늘리세요.', 'A swift airborne attacker. Slow it to extend its time under fire.'],
  boss: ['충격파를 충전할 때 약점이 드러납니다. 강화 개체는 증원을 부르고 보호막과 침공로를 바꿉니다.', 'Its weak point opens while charging a pulse. The ascendant form calls reinforcements, cycles shields and changes routes.'],
  aegis: ['보호막이 주기적으로 돌아옵니다. 집중 사격으로 보호막을 깨면 잠시 움직이지 못합니다.', 'Its barrier periodically recharges. Focus fire to break it and briefly stun the carrier.'],
  mender: ['회복하는 동안 이동이 느려집니다. 무리가 다시 전진하기 전에 포격을 집중하세요.', 'It slows down to heal nearby allies. Focus the healer before the formation moves on.'],
  phaser: ['앞쪽 경로로 순간이동합니다. 길 한 지점에 화력을 몰기보다 다음 굽이까지 사거리를 겹치세요.', 'It jumps forward along the route. Cover the next bend as well as its current position.'],
} as const satisfies Record<EnemyKind, readonly [string, string]>

export const synergyNames = {
  frostRail: ['빙결 관통', 'Cryo piercer'], arcFrost: ['연쇄 감속', 'Chilling arc'], sunPrism: ['광선 융합', 'Beam fusion'],
} as const satisfies Record<SynergyId, readonly [string, string]>

const arcSlow = Math.round((1 - SYNERGIES.arcFrost.slowFactor) * 100)
export const synergyDescriptions = {
  frostRail: [`감속된 적에게 레일 피해 ×${SYNERGIES.frostRail.damage}`, `Rail damage ×${SYNERGIES.frostRail.damage} against slowed enemies`],
  arcFrost: [`연쇄 전격이 ${SYNERGIES.arcFrost.slowDuration}초 동안 ${arcSlow}% 감속`, `Chain lightning slows targets by ${arcSlow}% for ${SYNERGIES.arcFrost.slowDuration}s`],
  sunPrism: [`광휘 포격대·프리즘 피해 ×${SYNERGIES.sunPrism.damage}`, `Sunburst and Prism damage ×${SYNERGIES.sunPrism.damage}`],
} as const satisfies Record<SynergyId, readonly [string, string]>
