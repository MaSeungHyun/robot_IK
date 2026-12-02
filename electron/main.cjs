const { app, BrowserWindow, ipcMain, protocol, powerSaveBlocker, Menu, dialog } = require('electron')
const path = require('node:path')
const crypto = require('node:crypto')

const { createSplashWindow } = require('./splashWindow.cjs')
const { createLoginWindow } = require('./loginWindow.cjs')
const { createManagerWindow } = require('./managerWindow.cjs')
const { readEditorBounds, saveEditorBounds, cascadeEditorBounds } = require('./editorBounds.cjs')
const { registerProjectIpc, projectNameOf } = require('./projects.cjs')
const { registerServerIpc, registerServerAssetProtocol, warmServerSession } = require('./serverClient.cjs')

protocol.registerSchemesAsPrivileged([
  // fetch · 워커 · wasm · 공개 자산이 배포 exe 안의 dist 에서 그대로 읽히도록 권한을 연다
  { scheme: 'simulator', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  // 프로젝트에 받은 서버 에셋(암호화 model.bin)을 메인이 복호화해 GLTFLoader 에 fetch 로 내준다. electron/serverClient.cjs ASSET_SCHEME
  { scheme: 'simulator-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
])

/**
 * 모델·워밍업이 끝나지 않아도(로딩 오류 등) 첫 페인트 뒤 이 시간(ms)이 지나면 스플래시를 닫고 메인 창을 띄운다.
 * 정상 로딩 완료를 기다리지 않고 넘기는 실패 대비 한도이며, 이 시간에 맞춰 진행률을 채우지 않는다
 */
const MAIN_READY_FALLBACK_MS = 90_000

/** 스플래시 진행 바가 100%까지 채워지는 전환 시간 (ms). StartupOverlay 의 완료 전환과 같아야 한다 */
const SPLASH_COMPLETE_TRANSITION_MS = 500

/** 스플래시 바가 100%에 도달한 뒤 메인 창으로 넘어가기 전 유지 시간 (ms) */
const SPLASH_COMPLETE_HOLD_MS = 400

/** 헤더 높이 (px). src/index.css --titlebar-height 와 같아야 한다 */
const TITLE_BAR_HEIGHT = 32

/** 헤더 아래 테두리(1px). CSS 타이틀바 높이는 overlay + 1px */
const TITLE_BAR_BORDER = 1

/** 윈도우 버튼 오버레이 높이. Bridge와 같이 32px, 아래 1px 보더는 CSS가 담당한다 */
const TITLE_BAR_OVERLAY_HEIGHT = TITLE_BAR_HEIGHT

/** 타이틀바 배경(--titlebar-bg)과 맞춤 */
const TITLE_BAR_COLOR = '#121417'

/** 타이틀바 아이콘·글자(--titlebar-fg)와 맞춤 */
const TITLE_BAR_SYMBOL_COLOR = '#f2f5f6'

/** 편집기 헤더 높이 (px). src/index.css --editor-header-height 와 같아야 한다 */
const EDITOR_CHROME_HEIGHT = 40

/** 편집기 헤더 배경(--color-bg-primary)과 맞춤 */
const EDITOR_TITLE_BAR_COLOR = '#1b1c1f'

/** 편집기 헤더 글자(--color-text-primary)와 맞춤 */
const EDITOR_TITLE_BAR_SYMBOL_COLOR = '#f0f0f0'

/** 렌더러가 첫 화면 준비를 알리는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const READY_CHANNEL = 'simulator:renderer-ready'

/** 렌더러가 윈도우 버튼 색을 맞출 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const OVERLAY_CHANNEL = 'simulator:set-title-bar-overlay'

/** 렌더러가 캐시를 무시한 강제 새로고침을 요청할 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const RELOAD_CHANNEL = 'simulator:reload-ignoring-cache'

/** 메인 창이 스플래시 진행률을 알릴 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const PROGRESS_CHANNEL = 'simulator:splash-progress'

/** 스플래시 창이 최신 진행률을 동기적으로 읽을 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const GET_PROGRESS_CHANNEL = 'simulator:get-splash-progress'

/** 시뮬레이션 실행 중 OS가 앱을 절전하지 않게 할 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const POWER_SAVE_CHANNEL = 'simulator:set-power-save'

/** 로그인 창에서 프로젝트 매니저 창을 열 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const OPEN_WORKSPACE_CHANNEL = 'simulator:open-workspace'

/** 매니저에서 편집기 창을 열 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const OPEN_PROJECT_WINDOW_CHANNEL = 'simulator:open-project-window'

/** 렌더러가 네이티브 창 제목을 바꿀 때 쓰는 IPC 채널 */
const SET_TITLE_CHANNEL = 'simulator:set-window-title'

const WINDOW_MINIMIZE_CHANNEL = 'simulator:window-minimize'
const WINDOW_TOGGLE_MAXIMIZE_CHANNEL = 'simulator:window-toggle-maximize'
const WINDOW_CLOSE_CHANNEL = 'simulator:window-close'
const WINDOW_IS_MAXIMIZED_CHANNEL = 'simulator:window-is-maximized'
const WINDOW_MAXIMIZE_CHANGED_CHANNEL = 'simulator:window-maximize-changed'

/** 렌더러가 앱을 종료할 때 쓰는 IPC 채널 */
const QUIT_CHANNEL = 'simulator:quit'

/** 메인 창 닫기/종료를 렌더러에 물어본다 */
const CLOSE_REQUESTED_CHANNEL = 'simulator:close-requested'

/** 렌더러가 저장 확인 후 닫기/종료를 진행한다 */
const ALLOW_CLOSE_CHANNEL = 'simulator:allow-close'

/** 렌더러가 저장 확인을 취소한다 */
const DISMISS_CLOSE_CHANNEL = 'simulator:dismiss-close'

/** 렌더러가 닫기 요청을 받아 저장 확인을 시작했음을 알린다 */
const CLOSE_ACK_CHANNEL = 'simulator:close-ack'

/** 렌더러가 닫기 요청에 응답하지 않으면 이 시간(ms) 뒤에 창을 닫는다. 새로고침 직후 리스너 공백을 막는다 */
const CLOSE_PROMPT_TIMEOUT_MS = 1500

/** 렌더러가 앱 버전을 동기적으로 읽을 때 쓰는 IPC 채널 */
const GET_VERSION_CHANNEL = 'simulator:get-version'

/** 시뮬레이터 창에서 로그인 창으로 돌아갈 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const SWITCH_COMPANY_CHANNEL = 'simulator:switch-company'

/** 렌더러가 시작 회사 id를 동기적으로 읽을 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const GET_COMPANY_ID_CHANNEL = 'simulator:get-company-id'

/** 시뮬레이터 창 preload 에 넘기는 회사 id 인자 접두사 (electron/preload.cjs 와 같아야 한다) */
const COMPANY_ID_ARG_PREFIX = '--simulator-company='

/** 편집기 창 preload 에 넘기는 프로젝트 경로 인자 접두사 (electron/preload.cjs 와 같아야 한다) */
const PROJECT_PATH_ARG_PREFIX = '--simulator-project='

/** 편집기 창 preload 에 넘기는 서버 에셋 범위 토큰 인자 접두사 (electron/preload.cjs 와 같아야 한다) */
const ASSET_SCOPE_ARG_PREFIX = '--simulator-asset-scope='

/** 배포 빌드에서는 개발자 도구를 열 수 없다 (네트워크·메모리에서 에셋을 꺼내지 못하게). 개발 중에는 연다 */
const DEVTOOLS_ENABLED = !app.isPackaged

/** 편집기 창 최소 크기 (px) */
const EDITOR_MIN_WIDTH = 1024
const EDITOR_MIN_HEIGHT = 640

const COMPANY_IDS = new Set(['grapicar', 'hyundai-wia'])

/**
 * 포커스가 없거나 창이 가려져도 렌더러·타이머가 느려지지 않게 Chromium에 넘기는 스위치.
 * app ready 이전, 가능하면 requestSingleInstanceLock 이전에도 켜 두어야 한다.
 */
const DISABLE_BACKGROUND_THROTTLE_SWITCHES = [
  'disable-renderer-backgrounding',
  'disable-background-timer-throttling',
  'disable-backgrounding-occluded-windows',
]

/** 맥 신호등 버튼 한 변 (px) */
const TRAFFIC_LIGHT_SIZE = 12

/** 맥 신호등 왼쪽 여백 (px) */
const TRAFFIC_LIGHT_X = 16

/** 맥 신호등을 헤더 콘텐츠 영역(테두리 제외) 세로 중앙에 둔다 */
const TRAFFIC_LIGHT_Y = Math.round((TITLE_BAR_OVERLAY_HEIGHT - TRAFFIC_LIGHT_SIZE) / 2)

/** 편집기 헤더가 더 높아서 맥 신호등을 그 높이에 맞춰 세로 중앙에 둔다 */
const EDITOR_TRAFFIC_LIGHT_Y = Math.round((EDITOR_CHROME_HEIGHT - TRAFFIC_LIGHT_SIZE) / 2)

/** 배포 exe 의 userData 폴더 이름 (%APPDATA% 아래). 개발용 `electron .` 과 캐시 폴더를 나눠 같은 PC 에서 함께 켜도 캐시 잠금이 충돌하지 않는다 */
const PACKAGED_USER_DATA_DIR = 'Factory Simulator'

if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), PACKAGED_USER_DATA_DIR))

for (const flag of DISABLE_BACKGROUND_THROTTLE_SWITCHES) {
  app.commandLine.appendSwitch(flag)
}

let loginWindow = null
let managerWindow = null

/**
 * 열려 있는 편집기 창. 키(창 id)는 프로젝트 이름이다.
 * 같은 이름의 다른 프로젝트가 이미 열려 있으면 "이름 (2)", "이름 (3)" 처럼 번호를 붙여 구분한다.
 * 같은 프로젝트(경로)를 다시 열면 새로 만들지 않고 기존 창으로 포커스한다.
 * 저장 확인·스플래시·로딩 상태·창 크기 저장은 모두 이 항목(entry)별로 따로 가진다.
 */
const editors = new Map()

/** 현재 시뮬레이터 창에 전달된 회사 id. 로그인 화면에서는 null */
let activeCompanyId = null

/** 숨은 매니저 창을 로딩 중이면 true */
let workspaceOpening = false

/** 앱이 종료 절차에 들어갔으면 true. 편집기를 닫아도 매니저를 다시 띄우지 않는다 */
let isQuitting = false

/** 창 정리·전환 중이면 true. 창이 잠깐 없어도 앱이 종료되지 않게 한다 */
let transitioning = false

/** 모든 편집기를 닫은 뒤 이어서 할 일. 'quit' 은 앱 종료, 'login' 은 로그인 창으로 복귀. 없으면 null */
let pendingExit = null

/** 시뮬레이션이 실행 중이라 절전을 막아 달라고 한 편집기 창들 */
const powerSaveRequesters = new Set()

/** 시뮬레이션이 실행 중일 때 쓰는 prevent-app-suspension 토큰. 없으면 null. */
let powerSaveId = null

function refreshPowerSave() {
  if (powerSaveRequesters.size > 0) {
    if (powerSaveId === null) powerSaveId = powerSaveBlocker.start('prevent-app-suspension')
    return
  }

  if (powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
    powerSaveBlocker.stop(powerSaveId)
  }
  powerSaveId = null
}

/** 시뮬레이션이 재생 중인 편집기가 하나라도 있으면 OS가 앱을 절전하지 않게 한다. */
function setEditorPowerSave(entry, enabled) {
  if (enabled) powerSaveRequesters.add(entry)
  else powerSaveRequesters.delete(entry)
  refreshPowerSave()
}

function isCompanyId(value) {
  return typeof value === 'string' && COMPANY_IDS.has(value)
}

function isFromWindow(event, window) {
  return Boolean(
    window
    && !window.isDestroyed()
    && event.sender === window.webContents
    && event.senderFrame === event.sender.mainFrame,
  )
}

/** IPC 를 보낸 창이 어느 편집기 창인지. 편집기 창이 아니면 null */
function editorOf(event) {
  for (const entry of editors.values()) {
    if (isFromWindow(event, entry.window)) return entry
  }
  return null
}

function senderWindow(event) {
  const entry = editorOf(event)
  if (entry) return entry.window
  if (isFromWindow(event, managerWindow)) return managerWindow
  if (isFromWindow(event, loginWindow)) return loginWindow
  return null
}

function editorWindows() {
  return [...editors.values()].map((entry) => entry.window).filter((window) => window && !window.isDestroyed())
}

/** 지금 포커스가 있는 편집기 창. 없으면 가장 나중에 연 창 */
function focusedEditor() {
  let last = null
  for (const entry of editors.values()) {
    if (!entry.window || entry.window.isDestroyed()) continue
    if (entry.window.isFocused()) return entry
    last = entry
  }
  return last
}

function visibleWindow() {
  if (managerWindow && !managerWindow.isDestroyed() && managerWindow.isVisible()) return managerWindow
  // 아직 스플래시가 끝나지 않은 편집기는 포커스 대상으로 쓰지 않는다
  for (const entry of editors.values()) {
    if (entry.revealed && entry.window && !entry.window.isDestroyed() && entry.window.isVisible()) return entry.window
  }
  if (loginWindow && !loginWindow.isDestroyed() && loginWindow.isVisible()) return loginWindow
  if (startupSplash.window && !startupSplash.window.isDestroyed()) return startupSplash.window
  for (const entry of editors.values()) {
    const splash = entry.splash && entry.splash.window
    if (splash && !splash.isDestroyed()) return splash
  }
  return null
}

function closeWindow(window) {
  if (window && !window.isDestroyed()) window.close()
}

// exe 를 두 번 실행하면 창을 새로 띄우지 않고 이미 켜진 창을 앞으로 가져온다
const hasInstanceLock = app.requestSingleInstanceLock()

if (!hasInstanceLock) app.quit()

app.on('second-instance', () => {
  const window = visibleWindow()
  if (!window || window.isDestroyed()) return

  if (window.isMinimized()) window.restore()
  window.focus()
})

const SPLASH_STATUS_MAX = 80
const SPLASH_DETAIL_MAX = 120

function parseSplashText(value, maxLength) {
  if (typeof value !== 'string') return undefined

  const text = value.replace(/\s+/g, ' ').trim()
  if (!text) return undefined

  return text.slice(0, maxLength)
}

function parseSplashProgress(payload) {
  if (!payload || typeof payload !== 'object') return null

  const raw = Number(payload.percent)
  if (!Number.isFinite(raw)) return null

  const done = Boolean(payload.done)
  const percent = Math.max(0, Math.min(100, raw))
  const status = parseSplashText(payload.status, SPLASH_STATUS_MAX)
  const detail = parseSplashText(payload.detail, SPLASH_DETAIL_MAX)

  // 로딩이 끝나기 전에는 100%를 보여 주지 않는다
  const parsed = { percent: done ? 100 : Math.min(percent, 99), done }
  if (status) parsed.status = status
  if (detail) parsed.detail = detail
  return parsed
}

function isBootstrapSplashStatus(status) {
  return !status
    || status === 'Initializing workspace'
    || status === 'Preparing login screen'
    || status === 'Loading project data'
}

/**
 * 스플래시 창 하나와 그 진행률. 앱 시작(로그인)용 하나와 편집기 창마다 하나씩 따로 둬서
 * 프로젝트를 여러 개 동시에 열어도 진행률·표시·닫기가 서로 섞이지 않는다.
 */
function createSplashState() {
  return { window: null, progress: { percent: 0, done: false } }
}

/** 앱 시작 때 로그인 창이 뜰 때까지 보여 주는 스플래시 */
const startupSplash = createSplashState()

function sendProgress(state, payload) {
  const latest = state.progress
  if (latest.done || payload.done) {
    state.progress = {
      percent: 100,
      done: true,
      status: payload.status || latest.status || 'Complete',
      detail: payload.detail || latest.detail || 'Ready',
    }
  } else {
    state.progress = {
      percent: Math.max(latest.percent, payload.percent),
      done: false,
      status: payload.status || latest.status,
      detail: payload.detail || latest.detail,
    }
  }

  const window = state.window
  if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send(PROGRESS_CHANNEL, state.progress)
  }
}

function sendProgressToSplash(payload) {
  sendProgress(startupSplash, payload)
}

function showSplash(state) {
  if (state.window && !state.window.isDestroyed()) {
    sendProgress(state, state.progress)
    if (!state.window.isVisible()) {
      state.window.show()
      state.window.focus()
    }
    return state.window
  }

  state.progress = { percent: 0, done: false }
  const window = createSplashWindow(loadRenderer, lockNavigation)
  state.window = window
  window.webContents.on('did-finish-load', () => {
    if (state.window === window) sendProgress(state, state.progress)
  })
  window.once('closed', () => {
    if (state.window === window) state.window = null
  })
  return window
}

function closeSplashState(state) {
  if (state.window && !state.window.isDestroyed()) state.window.close()
}

function closeSplash() {
  closeSplashState(startupSplash)
}

/** IPC 를 보낸 스플래시 창의 상태 (앱 시작용 또는 어느 편집기의 것) */
function splashStateOf(event) {
  if (isFromWindow(event, startupSplash.window)) return startupSplash
  for (const entry of editors.values()) {
    if (isFromWindow(event, entry.splash.window)) return entry.splash
  }
  return null
}

// ---------------------------------------------------------------------------
// 프로젝트 매니저·로그인 창의 표시 상태 (편집기 창은 entry 마다 따로 가진다)
// ---------------------------------------------------------------------------

let painted = false
let rendererReady = false
let revealed = false
let revealWaiters = []

function resetRevealState() {
  painted = false
  rendererReady = false
  revealed = false
  revealWaiters = []
  startupSplash.progress = { percent: 0, done: false }
}

function flushRevealWaiters() {
  for (const resolve of revealWaiters) resolve()
  revealWaiters = []
}

/** 매니저를 보이게 한다. 숨겨져 있으면 보이고, 최소화돼 있으면 복원한다. 없으면 false */
function focusManager() {
  if (!managerWindow || managerWindow.isDestroyed()) return false

  managerWindow.setSkipTaskbar(false)
  if (managerWindow.isMinimized()) managerWindow.restore()
  if (!managerWindow.isVisible()) managerWindow.show()
  managerWindow.focus()
  return true
}

function closeLoginWindow() {
  const login = loginWindow
  loginWindow = null
  closeWindow(login)
}

/** 매니저 창이 첫 페인트와 렌더러 준비를 마치면 보여 주고 스플래시·로그인 창을 닫는다 */
function revealManagerWindow() {
  if (revealed || !painted || !rendererReady || !managerWindow || managerWindow.isDestroyed()) return

  revealed = true
  workspaceOpening = false
  focusManager()

  closeSplash()
  closeLoginWindow()
  flushRevealWaiters()
}

function markRendererReady() {
  if (rendererReady) return

  rendererReady = true
  revealManagerWindow()
}

// ---------------------------------------------------------------------------
// 편집기 창 (프로젝트마다 하나)
// ---------------------------------------------------------------------------

function clearEditorTimers(entry) {
  if (entry.fallbackTimer) {
    clearTimeout(entry.fallbackTimer)
    entry.fallbackTimer = null
  }
  if (entry.fallbackHoldTimer) {
    clearTimeout(entry.fallbackHoldTimer)
    entry.fallbackHoldTimer = null
  }
  clearClosePrompt(entry)
}

function flushEditorRevealWaiters(entry) {
  for (const resolve of entry.revealWaiters) resolve()
  entry.revealWaiters = []
}

function normalizeProjectPath(projectPath) {
  return path.resolve(String(projectPath)).toLowerCase()
}

function findEditorByPath(projectPath) {
  const target = normalizeProjectPath(projectPath)
  for (const entry of editors.values()) {
    if (entry.projectPath === target) return entry
  }
  return null
}

/** 프로젝트 이름으로 창 id 를 만든다. 이미 쓰는 이름이면 번호를 붙인다 */
function uniqueEditorKey(name) {
  if (!editors.has(name)) return name
  let n = 2
  while (editors.has(`${name} (${n})`)) n += 1
  return `${name} (${n})`
}

function isProjectOpenInEditor(projectPath) {
  return Boolean(findEditorByPath(projectPath))
}

/** 편집기 창 하나를 앞으로 가져온다. 아직 로딩 중이면 스플래시를 앞으로 가져온다 */
function focusEditor(entry) {
  if (showEditorWindow(entry, "focus")) return

  const splashWindow = entry.splash && entry.splash.window
  if (splashWindow && !splashWindow.isDestroyed()) {
    if (splashWindow.isMinimized()) splashWindow.restore()
    splashWindow.show()
    splashWindow.focus()
  }
}

function persistEditorBounds(entry) {
  saveEditorBounds(app.getPath('userData'), entry.window, entry.key)
}

/** 닫기 확인 대기와 응답 제한 타이머를 비운다 */
function clearClosePrompt(entry) {
  entry.closePromptPending = false
  if (entry.closePromptTimer) {
    clearTimeout(entry.closePromptTimer)
    entry.closePromptTimer = null
  }
}

/** 새로고침·렌더러 재시작 때 이전 페이지의 닫기 대기를 버린다. 안 그러면 닫기 버튼이 더 이상 동작하지 않는다 */
function resetEditorCloseState(entry) {
  clearClosePrompt(entry)
}

/** 이 편집기를 저장 확인 없이 바로 닫는다 (렌더러가 이미 확인했거나 잃을 변경이 없을 때) */
function closeEditorNow(entry) {
  entry.allowClose = true
  clearClosePrompt(entry)
  if (entry.window && !entry.window.isDestroyed()) entry.window.close()
}

/** 렌더러에 닫기/종료를 물어본다. 저장 확인은 그 창의 렌더러가 한다 */
function requestEditorClose(entry, reason) {
  const window = entry.window
  if (!window || window.isDestroyed()) return

  // 아직 화면에 뜨지 않은(로딩 중) 창이거나 렌더러가 멈추면 저장 확인을 보낼 수 없다. 바로 닫는다
  if (!entry.revealed || entry.unresponsive || !window.webContents || window.webContents.isDestroyed()) {
    closeEditorNow(entry)
    return
  }

  if (entry.closePromptPending) return

  entry.closePromptPending = true
  if (entry.closePromptTimer) clearTimeout(entry.closePromptTimer)
  entry.closePromptTimer = setTimeout(() => {
    entry.closePromptTimer = null
    if (editors.get(entry.key) !== entry || !entry.closePromptPending || entry.allowClose) return
    // 렌더러가 요청을 받지 못했다 (새로고침 직후 리스너 없음 등). 닫기 버튼이 멈추지 않게 창을 닫는다
    closeEditorNow(entry)
  }, CLOSE_PROMPT_TIMEOUT_MS)
  window.webContents.send(CLOSE_REQUESTED_CHANNEL, reason === 'close' ? 'close' : 'quit')
}

/** 메인 프레임이 다시 불러지거나 렌더러가 죽으면 닫기 대기 플래그를 비운다 */
function watchEditorCloseSafety(entry) {
  const window = entry.window
  if (!window || window.isDestroyed() || !window.webContents) return
  const contents = window.webContents
  const reset = () => {
    if (editors.get(entry.key) === entry) resetEditorCloseState(entry)
  }
  contents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame === false || isInPlace === true) return
    reset()
  })
  contents.on('did-start-loading', reset)
  contents.on('did-finish-load', reset)
  contents.on('render-process-gone', reset)
}

/**
 * 편집기 창을 화면에 띄우는 유일한 함수.
 * 기본은 워밍업 완료(rendererReady, 스플래시 진행률 100% 이후 준비 신호)일 때만 show 한다.
 * 예외는 스플래시가 진짜로 실패·닫힌 경우(splashFailed)와 기존 90초 한도(fallback)뿐이다.
 */
function showEditorWindow(entry, reason) {
  const window = entry.window
  if (!window || window.isDestroyed()) return false

  if (entry.revealed) {
    if (window.isMinimized()) window.restore()
    if (!window.isVisible()) {
      entry.showing = true
      window.setSkipTaskbar(false)
      window.show()
    }
    window.focus()
    console.log("[editor-show]", { reason, key: entry.key, already: true })
    return true
  }

  const allowed = entry.painted && (entry.rendererReady || entry.splashFailed || reason === "fallback")
  if (!allowed) {
    console.log("[editor-show]", {
      reason,
      key: entry.key,
      skipped: true,
      painted: entry.painted,
      ready: entry.rendererReady,
      failed: entry.splashFailed,
    })
    return false
  }

  console.log("[editor-show]", { reason, key: entry.key })
  entry.revealed = true
  entry.showing = true
  clearEditorTimers(entry)
  window.setSkipTaskbar(false)
  // 최대화는 show 뒤에 적용한다. maximize() 는 숨긴 창을 바로 보여 주므로 로딩 중에 호출하면 스플래시보다 먼저 편집기가 뜬다
  window.show()
  if (entry.pendingMaximize && !window.isDestroyed()) window.maximize()
  if (!window.isDestroyed()) window.focus()

  if (!window.isDestroyed() && window.webContents && !window.webContents.isDestroyed()) {
    window.webContents.setBackgroundThrottling(true)
  }

  closeSplashState(entry.splash)
  flushEditorRevealWaiters(entry)
  return true
}

function revealEditorWindow(entry, reason) {
  return showEditorWindow(entry, reason || "ready")
}

function markSplashFailed(entry, reason) {
  if (entry.revealed || editors.get(entry.key) !== entry) return
  entry.splashFailed = true
  showEditorWindow(entry, reason)
}

/** 스플래시가 실패하거나 사용자에 의해 닫혀도 숨은 편집기가 남지 않게 한다. 취소된 로드(ERR_ABORTED)는 실패로 보지 않는다. */
function watchSplashSafety(entry) {
  const splashWindow = entry.splash && entry.splash.window
  if (!splashWindow || splashWindow.isDestroyed()) {
    markSplashFailed(entry, "splash-missing")
    return
  }

  splashWindow.once("closed", () => {
    markSplashFailed(entry, "splash-closed")
  })
  splashWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    // 하위 리소스 실패나 탐색이 취소된 경우(-3 ERR_ABORTED)는 스플래시가 살아 있을 수 있다. 그때 편집기를 띄우면 안 된다.
    if (!isMainFrame || errorCode === -3) return
    console.warn("[editor-show] splash did-fail-load", { errorCode, errorDescription, validatedURL, key: entry.key })
    markSplashFailed(entry, "splash-fail-load")
  })
  splashWindow.webContents.once("render-process-gone", (_event, details) => {
    console.warn("[editor-show] splash render-process-gone", details, entry.key)
    markSplashFailed(entry, "splash-render-gone")
  })
}

function markEditorReady(entry) {
  if (entry.rendererReady) return

  entry.rendererReady = true
  showEditorWindow(entry, "ready")
}

function scheduleEditorFallback(entry) {
  clearEditorTimers(entry)
  entry.fallbackTimer = setTimeout(() => {
    entry.fallbackTimer = null
    if (entry.revealed || editors.get(entry.key) !== entry) return

    // 실패 한도: 진행 바를 100%까지 보여 준 뒤 편집기 창으로 넘긴다
    sendProgress(entry.splash, { percent: 100, done: true, status: 'Complete', detail: 'Simulator ready' })
    entry.fallbackHoldTimer = setTimeout(() => {
      entry.fallbackHoldTimer = null
      if (editors.get(entry.key) === entry) showEditorWindow(entry, "fallback")
    }, SPLASH_COMPLETE_TRANSITION_MS + SPLASH_COMPLETE_HOLD_MS)
  }, MAIN_READY_FALLBACK_MS)
}

/** 편집기가 모두 닫힌 뒤 이어서 해야 할 일(앱 종료 / 로그인 복귀)을 마무리한다 */
function finishPendingExit() {
  const exit = pendingExit
  pendingExit = null
  if (exit === 'quit') {
    isQuitting = true
    app.quit()
    return
  }
  if (exit === 'login') {
    void returnToLogin().catch((error) => {
      console.error('Failed to return to the login window:', error)
    })
  }
}

/**
 * 모든 편집기를 닫고 이어서 앱을 끝내거나(quit) 로그인으로 돌아간다(login).
 * 저장 안 된 변경은 각 편집기 렌더러가 자기 창에서 확인한다: 열려 있는 편집기마다 닫기를 요청하고 앞으로 가져온다.
 * source 는 이미 확인을 마친 요청 창(없으면 null). 어느 한 창에서 취소하면 DISMISS 핸들러가 pendingExit 를 비워 전체가 중단된다.
 */
function beginExit(kind, source) {
  pendingExit = kind

  const others = [...editors.values()].filter((entry) => entry !== source)
  if (source) closeEditorNow(source)

  if (!source && others.length === 0) {
    finishPendingExit()
    return
  }

  for (const entry of others) {
    focusEditor(entry)
    requestEditorClose(entry, kind === 'quit' ? 'quit' : 'close')
  }
}

function handleEditorClosed(entry) {
  if (isQuitting) return

  if (pendingExit) {
    if (editors.size === 0) finishPendingExit()
    return
  }

  // 로그인 복귀·회사 전환으로 정리되는 창은 매니저를 다시 띄우지 않는다
  if (entry.discarded) return

  // 프로젝트를 닫으면 항상 매니저가 보인다. 숨겨져 있으면 보이고, 파괴됐으면 새로 만든다
  transitioning = true
  void showOrCreateManager()
    .catch((error) => {
      console.error('Failed to return to the project manager:', error)
    })
    .finally(() => {
      transitioning = false
    })
}

function devServerUrl() {
  if (app.isPackaged || !process.env.SIMULATOR_DEV_URL) return null

  const url = new URL(process.env.SIMULATOR_DEV_URL)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') {
    throw new Error('The Electron dev server must use HTTP on 127.0.0.1')
  }
  url.searchParams.set('electron', '1')
  return url
}

/** 메인·로그인·스플래시 창이 같은 렌더러를 쓴다. 쿼리로 창 종류와 회사 id를 구분한다 */
function loadRenderer(window, options = {}) {
  const devUrl = devServerUrl()
  const url = devUrl ?? new URL('simulator://app/')
  if (options.splash) url.searchParams.set('splash', '1')
  if (options.window) url.searchParams.set('window', options.window)
  if (options.companyId) url.searchParams.set('company', options.companyId)

  return window.loadURL(url.href)
}

function lockNavigation(window) {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
}

function createLoginWindowAndShow() {
  if (loginWindow && !loginWindow.isDestroyed()) {
    if (loginWindow.isMinimized()) loginWindow.restore()
    if (loginWindow.isVisible()) {
      loginWindow.focus()
      closeSplash()
      return Promise.resolve()
    }

    return new Promise((resolve) => {
      const window = loginWindow
      const finish = () => {
        window.removeListener('ready-to-show', onReady)
        window.removeListener('closed', onClosed)
        resolve()
      }
      const onReady = () => {
        if (loginWindow === window && !window.isDestroyed()) {
          window.show()
          window.focus()
          closeSplash()
        }
        finish()
      }
      const onClosed = () => finish()
      window.once('ready-to-show', onReady)
      window.once('closed', onClosed)
    })
  }

  const window = createLoginWindow()
  loginWindow = window
  lockNavigation(window)
  watchWindowRendererSafety(window, { kind: 'login', getLabel: () => '로그인' })

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      if (error) reject(error)
      else resolve()
    }

    window.once('ready-to-show', () => {
      if (loginWindow === window && !window.isDestroyed()) {
        window.show()
        window.focus()
        closeSplash()
      }
      finish()
    })

    window.once('closed', () => {
      if (loginWindow === window) loginWindow = null
      finish()
    })

    sendProgressToSplash({
      percent: 0,
      done: false,
      status: 'Preparing login screen',
      detail: 'Loading login window',
    })

    loadRenderer(window, { window: 'login' }).catch((error) => {
      finish(error)
    })
  })
}


/**
 * 렌더러가 멈추거나 죽어도 네이티브 대화 상자로 다시 불러오거나 종료할 수 있게 한다.
 * 스플래시 창에는 쓰지 않는다.
 */
function watchWindowRendererSafety(window, options = {}) {
  if (!window || window.isDestroyed() || !window.webContents) return
  const contents = window.webContents
  const state = { promptOpen: false, reloading: false }

  const labelOf = () => {
    if (typeof options.getLabel === 'function') {
      const label = options.getLabel()
      if (typeof label === 'string' && label.trim()) return label.trim()
    }
    if (!window.isDestroyed()) {
      const title = window.getTitle()
      if (typeof title === 'string' && title.trim()) return title.trim()
    }
    return 'Factory Simulator'
  }

  const reload = () => {
    if (window.isDestroyed() || !window.webContents || window.webContents.isDestroyed()) return
    state.reloading = true
    if (typeof options.onReloading === 'function') options.onReloading()
    const next = window.webContents
    if (typeof next.forcefullyCrashRenderer === 'function') {
      next.once('render-process-gone', () => {
        if (window.isDestroyed() || !window.webContents || window.webContents.isDestroyed()) return
        window.webContents.reloadIgnoringCache()
      })
      next.forcefullyCrashRenderer()
      return
    }
    next.reloadIgnoringCache()
  }

  const quitApp = () => {
    isQuitting = true
    app.quit()
  }

  const showBox = (config) => dialog.showMessageBox(window.isDestroyed() ? undefined : window, {
    ...config,
    noLink: true,
  })

  contents.on('unresponsive', async () => {
    if (typeof options.onUnresponsive === 'function') options.onUnresponsive(true)
    if (state.promptOpen || state.reloading || window.isDestroyed() || isQuitting) return
    state.promptOpen = true
    const label = labelOf()
    let response = 0
    try {
      const result = await showBox({
        type: 'warning',
        title: '화면이 응답하지 않습니다',
        message: '화면이 응답하지 않습니다.',
        detail: `"${label}" 창을 기다리거나, 저장하지 않고 다시 불러오거나, 앱을 종료할 수 있습니다.`,
        buttons: ['기다리기', '다시 불러오기', '종료'],
        defaultId: 0,
        cancelId: 0,
      })
      response = result.response
    } finally {
      state.promptOpen = false
    }
    if (window.isDestroyed() || isQuitting) return
    if (response === 1) reload()
    else if (response === 2) quitApp()
  })

  contents.on('responsive', () => {
    if (typeof options.onUnresponsive === 'function') options.onUnresponsive(false)
  })

  contents.on('render-process-gone', async (_event, details) => {
    if (typeof options.onUnresponsive === 'function') options.onUnresponsive(false)
    if (state.reloading) {
      state.reloading = false
      return
    }
    if (!details || details.reason === 'clean-exit') return
    if (state.promptOpen || window.isDestroyed() || isQuitting) return
    console.warn('[renderer] render-process-gone', details, options.kind || '')
    state.promptOpen = true
    const label = labelOf()
    let response = 0
    try {
      const result = await showBox({
        type: 'error',
        title: '화면을 표시할 수 없습니다',
        message: '화면을 표시할 수 없습니다.',
        detail: `"${label}" 창이 예기치 않게 종료되었습니다. 다시 불러오거나 앱을 종료할 수 있습니다.`,
        buttons: ['다시 불러오기', '종료'],
        defaultId: 0,
        cancelId: 0,
      })
      response = result.response
    } finally {
      state.promptOpen = false
    }
    if (window.isDestroyed() || isQuitting) return
    if (response === 1) quitApp()
    else reload()
  })
}

/** 같은 프로젝트를 이어서 열 때 창이 겹치지 않게 어긋나게 배치하는 간격 (px) */
const EDITOR_CASCADE_STEP = 32

async function createEditorWindow(entry) {
  if (!isCompanyId(activeCompanyId)) {
    throw new Error('Cannot open the simulator window without a company id')
  }

  const isMac = process.platform === 'darwin'
  const saved = readEditorBounds(app.getPath('userData'), entry.key)
  const hasPosition = Number.isFinite(saved.x) && Number.isFinite(saved.y)
  // 이미 열린 편집기가 있으면 같은 자리에 겹치지 않게 조금씩 어긋나게 연다 (최대화로 열리는 창은 제외)
  const cascade = hasPosition && !saved.isMaximized ? (editors.size - 1) * EDITOR_CASCADE_STEP : 0
  const bounds = cascade > 0 ? cascadeEditorBounds(saved, cascade) : saved
  const window = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    ...(Number.isFinite(bounds.x) && Number.isFinite(bounds.y) ? { x: bounds.x, y: bounds.y } : { center: true }),
    minWidth: EDITOR_MIN_WIDTH,
    minHeight: EDITOR_MIN_HEIGHT,
    show: false,
    skipTaskbar: true,
    title: `${entry.name} - Factory Simulator`,
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#0a0b0d',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? { trafficLightPosition: { x: TRAFFIC_LIGHT_X, y: EDITOR_TRAFFIC_LIGHT_Y } } : {}),
    // Windows는 OS가 그리는 캡션 버튼을 쓴다. 렌더러가 멈춰도 최소화·최대화·닫기가 동작한다. 맥은 왼쪽 신호등만 유지한다.
    titleBarOverlay: isMac
      ? { height: EDITOR_CHROME_HEIGHT }
      : {
          color: EDITOR_TITLE_BAR_COLOR,
          symbolColor: EDITOR_TITLE_BAR_SYMBOL_COLOR,
          height: EDITOR_CHROME_HEIGHT,
        },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [
        `${COMPANY_ID_ARG_PREFIX}${activeCompanyId}`,
        `${PROJECT_PATH_ARG_PREFIX}${encodeURIComponent(entry.rawProjectPath)}`,
        `${ASSET_SCOPE_ARG_PREFIX}${entry.assetScope}`,
      ],
      devTools: DEVTOOLS_ENABLED,
      // 포커스가 없거나 가려지거나, 스플래시 동안 숨겨져 있어도 프레임·타이머가 줄어들지 않게 한다
      backgroundThrottling: false,
    },
  })
  entry.window = window

  lockNavigation(window)
  watchWindowRendererSafety(window, {
    kind: 'editor',
    getLabel: () => entry.name,
    onUnresponsive: (frozen) => {
      entry.unresponsive = Boolean(frozen)
    },
    onReloading: () => {
      entry.unresponsive = false
      resetEditorCloseState(entry)
    },
  })
  watchEditorCloseSafety(entry)

  entry.pendingMaximize = Boolean(bounds.isMaximized)

  // 공식 showEditorWindow 외의 경로(maximize, 메뉴, OS 작업 표시줄 등)로 창이 보이면 다시 숨긴다
  window.on("show", () => {
    if (entry.showing || entry.revealed) return
    console.warn("[editor-show]", { reason: "blocked-unexpected", key: entry.key })
    if (!window.isDestroyed()) {
      window.hide()
      window.setSkipTaskbar(true)
    }
  })

  window.webContents.on('did-start-loading', () => {
    if (entry.revealed || entry.splash.progress.done) return
    if (!isBootstrapSplashStatus(entry.splash.progress.status)) return
    sendProgress(entry.splash, {
      percent: 0,
      done: false,
      status: 'Loading project data',
      detail: 'Loading simulator',
    })
  })

  window.webContents.on('did-finish-load', () => {
    if (entry.revealed || entry.splash.progress.done) return
    if (!isBootstrapSplashStatus(entry.splash.progress.status)) return
    sendProgress(entry.splash, {
      percent: 0,
      done: false,
      status: 'Loading project data',
      detail: 'Reading project settings',
    })
  })

  window.once('ready-to-show', () => {
    entry.painted = true
    showEditorWindow(entry, "ready-to-show")
    scheduleEditorFallback(entry)
  })

  let boundsTimer = null
  const scheduleBoundsSave = () => {
    if (window.isDestroyed()) return
    if (boundsTimer) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => {
      boundsTimer = null
      if (!window.isDestroyed()) persistEditorBounds(entry)
    }, 250)
  }
  window.on('move', scheduleBoundsSave)
  window.on('resize', scheduleBoundsSave)
  window.on('maximize', scheduleBoundsSave)
  window.on('unmaximize', scheduleBoundsSave)

  const sendMaximized = () => {
    if (window.isDestroyed() || !window.webContents || window.webContents.isDestroyed()) return
    window.webContents.send(WINDOW_MAXIMIZE_CHANGED_CHANNEL, window.isMaximized())
  }
  window.on('maximize', sendMaximized)
  window.on('unmaximize', sendMaximized)

  window.on('close', (event) => {
    persistEditorBounds(entry)
    if (boundsTimer) {
      clearTimeout(boundsTimer)
      boundsTimer = null
    }
    if (entry.allowClose || isQuitting) return
    if (!window.webContents || window.webContents.isDestroyed()) return
    // 렌더러가 멈추면 저장 확인 IPC가 도착하지 않는다. 네이티브 닫기 버튼이 동작해야 한다
    if (entry.unresponsive) return
    event.preventDefault()
    requestEditorClose(entry, 'close')
  })

  window.on('closed', () => {
    clearEditorTimers(entry)
    flushEditorRevealWaiters(entry)
    closeSplashState(entry.splash)
    setEditorPowerSave(entry, false)
    if (editors.get(entry.key) === entry) editors.delete(entry.key)
    handleEditorClosed(entry)
  })

  await loadRenderer(window, { window: 'editor', companyId: activeCompanyId })
}

async function createManagerWindowAndLoad() {
  if (!isCompanyId(activeCompanyId)) {
    throw new Error('Cannot open the project manager without a company id')
  }

  const window = createManagerWindow({
    companyId: activeCompanyId,
    companyIdArgPrefix: COMPANY_ID_ARG_PREFIX,
  })
  managerWindow = window
  lockNavigation(window)
  watchWindowRendererSafety(window, { kind: 'manager', getLabel: () => '프로젝트' })
  window.setSkipTaskbar(false)

  window.once('ready-to-show', () => {
    if (managerWindow !== window) return
    painted = true
    revealManagerWindow()
  })

  window.on('closed', () => {
    if (managerWindow === window) managerWindow = null
  })

  await loadRenderer(window, { window: 'manager', companyId: activeCompanyId })
}

async function showOrCreateManager() {
  if (!isCompanyId(activeCompanyId)) {
    await returnToLogin()
    return
  }

  if (focusManager()) {
    closeSplash()
    return
  }

  resetRevealState()
  await createManagerWindowAndLoad()
}

async function startWorkspace(companyId) {
  if (workspaceOpening && activeCompanyId === companyId) return
  if (managerWindow && !managerWindow.isDestroyed() && activeCompanyId === companyId) {
    focusManager()
    closeSplash()
    closeLoginWindow()
    return
  }

  transitioning = true
  workspaceOpening = true
  activeCompanyId = companyId
  resetRevealState()
  // 로그인 창은 매니저가 준비되면 revealManagerWindow 가 닫는다.
  // 프로젝트 매니저는 3D 워밍업 전에 띄우므로 두 번째 스플래시는 쓰지 않는다.

  try {
    for (const entry of [...editors.values()]) {
      entry.discarded = true
      closeEditorNow(entry)
    }
    if (managerWindow && !managerWindow.isDestroyed()) {
      const previous = managerWindow
      managerWindow = null
      closeWindow(previous)
    }

    await createManagerWindowAndLoad()
  } catch (error) {
    workspaceOpening = false
    activeCompanyId = null
    closeSplash()
    if (loginWindow && !loginWindow.isDestroyed()) {
      if (loginWindow.isMinimized()) loginWindow.restore()
      loginWindow.show()
      loginWindow.focus()
    }
    throw error
  } finally {
    transitioning = false
  }
}

/**
 * 프로젝트마다 편집기 창을 따로 연다. 이미 열려 있으면 그 창으로 포커스한다.
 * 매니저는 숨기지 않는다: 열린 편집기가 있어도 계속 쓸 수 있고, 편집기를 닫으면 항상 매니저가 앞으로 온다.
 */
async function openProjectEditor(projectPath) {
  if (typeof projectPath !== 'string' || !projectPath.trim()) {
    throw new Error('Invalid project path')
  }
  if (!isCompanyId(activeCompanyId)) {
    throw new Error('Cannot open the editor window without a company id')
  }

  const rawProjectPath = path.resolve(projectPath.trim())
  const existing = findEditorByPath(rawProjectPath)
  if (existing) {
    focusEditor(existing)
    return
  }

  const name = projectNameOf(rawProjectPath) || path.basename(rawProjectPath) || 'Project'
  const entry = {
    key: uniqueEditorKey(name),
    name,
    projectPath: normalizeProjectPath(rawProjectPath),
    rawProjectPath,
    // simulator-asset://project/<assetScope>/... 가 이 창의 프로젝트 폴더만 가리키게 하는 임의 토큰
    assetScope: crypto.randomBytes(16).toString('hex'),
    window: null,
    splash: createSplashState(),
    painted: false,
    rendererReady: false,
    revealed: false,
    revealWaiters: [],
    allowClose: false,
    closePromptPending: false,
    closePromptTimer: null,
    unresponsive: false,
    discarded: false,
    splashFailed: false,
    showing: false,
    pendingMaximize: false,
    fallbackTimer: null,
    fallbackHoldTimer: null,
  }
  // 같은 프로젝트를 연달아 눌러도 창이 두 개 생기지 않게 로딩 시작 전에 먼저 등록한다
  editors.set(entry.key, entry)

  const splashWindow = showSplash(entry.splash)
  // 스플래시가 여러 개 동시에 떠도 겹치지 않게 조금씩 어긋나게 둔다
  const step = editors.size - 1
  if (step > 0 && splashWindow && !splashWindow.isDestroyed()) {
    const [x, y] = splashWindow.getPosition()
    splashWindow.setPosition(x + step * EDITOR_CASCADE_STEP, y + step * EDITOR_CASCADE_STEP)
  }
  sendProgress(entry.splash, {
    percent: 0,
    done: false,
    status: 'Loading project data',
    detail: 'Opening project',
  })
  watchSplashSafety(entry)

  try {
    await createEditorWindow(entry)
  } catch (error) {
    entry.discarded = true
    closeSplashState(entry.splash)
    if (editors.get(entry.key) === entry) editors.delete(entry.key)
    if (entry.window && !entry.window.isDestroyed()) {
      entry.allowClose = true
      entry.window.destroy()
    }
    focusManager()
    throw error
  }
}

async function returnToLogin() {
  if (transitioning) return
  if (
    loginWindow
    && !loginWindow.isDestroyed()
    && loginWindow.isVisible()
    && editors.size === 0
    && (!managerWindow || managerWindow.isDestroyed())
  ) {
    loginWindow.focus()
    return
  }

  transitioning = true
  workspaceOpening = false
  pendingExit = null
  activeCompanyId = null
  powerSaveRequesters.clear()
  refreshPowerSave()

  try {
    await createLoginWindowAndShow()

    for (const entry of [...editors.values()]) {
      entry.discarded = true
      closeEditorNow(entry)
    }

    if (managerWindow && !managerWindow.isDestroyed()) {
      const previous = managerWindow
      managerWindow = null
      closeWindow(previous)
    }

    closeSplash()
    resetRevealState()
  } finally {
    transitioning = false
  }
}

function start() {
  resetRevealState()
  activeCompanyId = null
  workspaceOpening = false
  transitioning = false

  showSplash(startupSplash)
  sendProgressToSplash({
    percent: 0,
    done: false,
    status: 'Initializing workspace',
    detail: 'Starting application',
  })
  createLoginWindowAndShow().catch((error) => {
    console.error('Failed to open the login window:', error)
    app.exit(1)
  })
}

ipcMain.handle(READY_CHANNEL, (event) => {
  const entry = editorOf(event)
  if (entry) {
    markEditorReady(entry)
    if (entry.revealed) return

    // 창이 실제로 보일 때 응답해서, 렌더러가 인트로를 숨은 창에서 시작하지 않게 한다
    return new Promise((resolve) => entry.revealWaiters.push(resolve))
  }

  if (!isFromWindow(event, managerWindow)) {
    throw new Error('Unauthorized renderer-ready request')
  }

  markRendererReady()
  if (revealed) return

  return new Promise((resolve) => revealWaiters.push(resolve))
})


function parseOverlayHex(value) {
  if (typeof value !== 'string') return null
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value.trim())
  if (!match) return null
  const raw = match[1]
  if (raw.length === 3) return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase()
  return `#${raw}`.toLowerCase()
}

ipcMain.on(GET_VERSION_CHANNEL, (event) => {
  event.returnValue = app.getVersion()
})

ipcMain.handle(QUIT_CHANNEL, (event) => {
  const entry = editorOf(event)
  if (!entry && !senderWindow(event)) {
    throw new Error('Unauthorized quit request')
  }
  // 열린 편집기마다 저장 확인을 거친 뒤 종료한다
  beginExit('quit', entry)
})

ipcMain.on(CLOSE_ACK_CHANNEL, (event) => {
  const entry = editorOf(event)
  if (!entry) return
  // 렌더러가 저장 확인을 시작했다. 응답 제한 타이머만 멈추고, 사용자가 확인할 때까지 기다린다
  if (entry.closePromptTimer) {
    clearTimeout(entry.closePromptTimer)
    entry.closePromptTimer = null
  }
})

ipcMain.handle(ALLOW_CLOSE_CHANNEL, (event, reason) => {
  const entry = editorOf(event)
  if (entry) {
    clearClosePrompt(entry)
    // 닫기: 이 편집기만 닫는다. 닫히면 매니저가 다시 보인다
    if (reason === 'close') {
      closeEditorNow(entry)
      return
    }
    // 종료: 이미 종료 절차 중이면 이 창만 닫고, 아니면 이 창이 시작점이 되어 나머지 편집기에도 확인을 요청한다
    if (pendingExit === 'quit') {
      closeEditorNow(entry)
      return
    }
    beginExit('quit', entry)
    return
  }

  // 매니저·로그인 창에는 저장할 프로젝트가 없다. 종료는 열린 편집기의 저장 확인을 거친다
  if (isFromWindow(event, managerWindow) || isFromWindow(event, loginWindow)) {
    if (reason === 'quit') beginExit('quit', null)
    return
  }

  throw new Error('Unauthorized allow-close request')
})

ipcMain.handle(DISMISS_CLOSE_CHANNEL, (event) => {
  const entry = editorOf(event)
  if (!entry) {
    throw new Error('Unauthorized dismiss-close request')
  }
  clearClosePrompt(entry)
  // 어느 창에서든 취소하면 종료·로그인 복귀 전체를 멈춘다
  pendingExit = null
})

ipcMain.handle(WINDOW_MINIMIZE_CHANNEL, (event) => {
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized window minimize request')
  }
  if (window.isDestroyed()) return
  window.minimize()
})

ipcMain.handle(WINDOW_TOGGLE_MAXIMIZE_CHANNEL, (event) => {
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized window maximize request')
  }
  if (window.isDestroyed()) return false
  if (window.isMaximized()) window.unmaximize()
  else window.maximize()
  return window.isMaximized()
})

ipcMain.handle(WINDOW_CLOSE_CHANNEL, (event) => {
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized window close request')
  }
  if (window.isDestroyed()) return
  // 네이티브 창 X와 같이 close 이벤트를 타서 저장 확인이 뜬다
  window.close()
})

ipcMain.handle(WINDOW_IS_MAXIMIZED_CHANNEL, (event) => {
  const window = senderWindow(event)
  if (!window || window.isDestroyed()) return false
  return window.isMaximized()
})

ipcMain.handle(SET_TITLE_CHANNEL, (event, title) => {
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized window title request')
  }
  if (window.isDestroyed()) return
  const next = typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : 'Factory Simulator'
  window.setTitle(next)
})

ipcMain.handle(OVERLAY_CHANNEL, (event, options) => {
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized title-bar overlay request')
  }
  if (window.isDestroyed() || process.platform === 'darwin') return

  const isEditor = Boolean(editorOf(event))
  window.setTitleBarOverlay({
    color: parseOverlayHex(options && options.color) ?? (isEditor ? EDITOR_TITLE_BAR_COLOR : TITLE_BAR_COLOR),
    symbolColor: parseOverlayHex(options && options.symbolColor) ?? (isEditor ? EDITOR_TITLE_BAR_SYMBOL_COLOR : TITLE_BAR_SYMBOL_COLOR),
    height: isEditor ? EDITOR_CHROME_HEIGHT : TITLE_BAR_OVERLAY_HEIGHT,
  })
})

ipcMain.handle(RELOAD_CHANNEL, (event) => {
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized reload request')
  }
  if (window.isDestroyed()) return

  event.sender.reloadIgnoringCache()
})

ipcMain.on(PROGRESS_CHANNEL, (event, payload) => {
  // 진행률은 편집기 창이 보낸다. 그 편집기의 스플래시에만 전달한다
  const entry = editorOf(event)
  if (!entry) return

  const parsed = parseSplashProgress(payload)
  if (!parsed) return

  sendProgress(entry.splash, parsed)
})

ipcMain.on(GET_PROGRESS_CHANNEL, (event) => {
  const state = splashStateOf(event)
  event.returnValue = state ? state.progress : null
})

ipcMain.on(POWER_SAVE_CHANNEL, (event, enabled) => {
  const entry = editorOf(event)
  if (!entry) return

  setEditorPowerSave(entry, Boolean(enabled))
})

ipcMain.handle(OPEN_WORKSPACE_CHANNEL, async (event, companyId) => {
  if (!isFromWindow(event, loginWindow)) {
    throw new Error('Unauthorized open-workspace request')
  }
  if (!isCompanyId(companyId)) {
    throw new Error('Invalid company id')
  }

  await startWorkspace(companyId)
})

ipcMain.handle(OPEN_PROJECT_WINDOW_CHANNEL, async (event, projectPath) => {
  // 매니저는 물론 편집기에서도 다른 프로젝트를 새 창으로 열 수 있다
  if (!isFromWindow(event, managerWindow) && !editorOf(event)) {
    throw new Error('Unauthorized open-project-window request')
  }

  await openProjectEditor(projectPath)
})

ipcMain.handle(SWITCH_COMPANY_CHANNEL, async (event) => {
  const entry = editorOf(event)
  if (!entry && !isFromWindow(event, managerWindow)) {
    throw new Error('Unauthorized switch-company request')
  }

  // 열린 편집기가 있으면 저장 확인을 거친 뒤 모두 닫고 로그인으로 돌아간다
  if (editors.size > 0) {
    beginExit('login', entry)
    return
  }

  await returnToLogin()
})

ipcMain.on(GET_COMPANY_ID_CHANNEL, (event) => {
  if (!senderWindow(event)) {
    event.returnValue = null
    return
  }

  event.returnValue = isCompanyId(activeCompanyId) ? activeCompanyId : null
})

registerProjectIpc({
  ipcMain,
  isFromWindow,
  getMainWindow: () => {
    const entry = focusedEditor()
    return entry ? entry.window : null
  },
  getWorkspaceWindows: () => [...editorWindows(), managerWindow],
  isProjectOpen: isProjectOpenInEditor,
})

// 서버 로그인·에셋 카탈로그. 토큰은 메인 프로세스에만 둔다
registerServerIpc({
  ipcMain,
  isAppWindow: (event) => Boolean(senderWindow(event)),
  // 서버 에셋은 편집기 창에 열린 프로젝트 폴더에만 받고 읽는다
  projectPathOf: (event) => {
    const entry = editorOf(event)
    return entry ? entry.rawProjectPath : null
  },
})

/** 편집기 창의 에셋 범위 토큰 → 그 창의 프로젝트 폴더. 닫힌 창의 토큰은 null */
function projectPathForAssetScope(scope) {
  for (const entry of editors.values()) {
    if (entry.assetScope === scope && entry.window && !entry.window.isDestroyed()) return entry.rawProjectPath
  }
  return null
}

/** 배포 빌드: 개발자 도구 단축키(F12, Ctrl+Shift+I/J/C)를 막고, 어떤 경로로든 열리면 바로 닫는다 */
function blockDevTools(contents) {
  if (DEVTOOLS_ENABLED) return
  contents.on('before-input-event', (event, input) => {
    const key = String(input.key || '').toLowerCase()
    const ctrl = input.control || input.meta
    if (key === 'f12' || (ctrl && input.shift && (key === 'i' || key === 'j' || key === 'c'))) event.preventDefault()
  })
  contents.on('devtools-opened', () => {
    contents.closeDevTools()
  })
}

app.on('web-contents-created', (_event, contents) => {
  blockDevTools(contents)
})

function installAppMenu() {
  // Default Edit menu roles register Ctrl+Z/C/V accelerators that swallow the keys
  // before the renderer sees them, so canvas undo/copy/paste never run.
  // registerAccelerator:false keeps the labels but lets the page handle the keys.
  const isMac = process.platform === 'darwin'
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Save', accelerator: 'CmdOrCtrl+S', registerAccelerator: false, click: () => { const entry = focusedEditor(); if (entry && !entry.window.isDestroyed()) entry.window.webContents.send('simulator:menu-save') } },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo', registerAccelerator: false },
        { role: 'redo', registerAccelerator: false },
        { type: 'separator' },
        { role: 'cut', registerAccelerator: false },
        { role: 'copy', registerAccelerator: false },
        { role: 'paste', registerAccelerator: false },
        { role: 'selectAll', registerAccelerator: false },
      ],
    },
    // 기본 View 메뉴에는 Toggle Developer Tools 가 있어 배포 빌드에서는 뺀다
    DEVTOOLS_ENABLED
      ? { role: 'viewMenu' }
      : {
          label: 'View',
          submenu: [
            { role: 'resetZoom' },
            { role: 'zoomIn' },
            { role: 'zoomOut' },
            { type: 'separator' },
            { role: 'togglefullscreen' },
          ],
        },
    { role: 'windowMenu' },
  ]))
}

app.whenReady().then(() => {
  if (!hasInstanceLock) return

  installAppMenu()
  registerServerAssetProtocol(protocol, { projectPathForScope: projectPathForAssetScope })
  warmServerSession()

  protocol.registerSource('simulator', {
    routes: [{
      match: { host: 'app' },
      source: { type: 'directory', root: path.join(app.getAppPath(), 'dist'), index: 'index.html' },
    }],
  })

  start()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length > 0) return
    if (isCompanyId(activeCompanyId)) {
      void showOrCreateManager().catch((error) => {
        console.error('Failed to restore the project manager:', error)
      })
      return
    }
    start()
  })
}).catch((error) => {
  console.error('Failed to initialize the simulator app:', error)
  app.exit(1)
})

app.on('before-quit', (event) => {
  if (isQuitting) return

  // 열린 편집기가 있으면 곧바로 끝내지 않고 각 창에서 저장 확인을 거친다
  if (editors.size > 0) {
    event.preventDefault()
    beginExit('quit', null)
    return
  }

  isQuitting = true
})

app.on('window-all-closed', () => {
  if (transitioning || workspaceOpening || editors.size > 0) return
  if (process.platform !== 'darwin') app.quit()
})
