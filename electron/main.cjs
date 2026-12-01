const { app, BrowserWindow, ipcMain, protocol, powerSaveBlocker, Menu } = require('electron')
const path = require('node:path')

const { createSplashWindow } = require('./splashWindow.cjs')
const { createLoginWindow } = require('./loginWindow.cjs')
const { registerProjectIpc } = require('./projects.cjs')

protocol.registerSchemesAsPrivileged([
  // fetch · 워커 · wasm · 공개 자산이 배포 exe 안의 dist 에서 그대로 읽히도록 권한을 연다
  { scheme: 'simulator', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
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

/** 로그인 창에서 시뮬레이터 창을 열 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const OPEN_WORKSPACE_CHANNEL = 'simulator:open-workspace'

/** 렌더러가 네이티브 창 제목을 바꿀 때 쓰는 IPC 채널 */
const SET_TITLE_CHANNEL = 'simulator:set-window-title'

/** 렌더러가 앱을 종료할 때 쓰는 IPC 채널 */
const QUIT_CHANNEL = 'simulator:quit'

/** 메인 창 닫기/종료를 렌더러에 물어본다 */
const CLOSE_REQUESTED_CHANNEL = 'simulator:close-requested'

/** 렌더러가 저장 확인 후 닫기/종료를 진행한다 */
const ALLOW_CLOSE_CHANNEL = 'simulator:allow-close'

/** 렌더러가 저장 확인을 취소한다 */
const DISMISS_CLOSE_CHANNEL = 'simulator:dismiss-close'

/** 렌더러가 앱 버전을 동기적으로 읽을 때 쓰는 IPC 채널 */
const GET_VERSION_CHANNEL = 'simulator:get-version'

/** 시뮬레이터 창에서 로그인 창으로 돌아갈 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const SWITCH_COMPANY_CHANNEL = 'simulator:switch-company'

/** 렌더러가 시작 회사 id를 동기적으로 읽을 때 쓰는 IPC 채널 (electron/preload.cjs 와 같아야 한다) */
const GET_COMPANY_ID_CHANNEL = 'simulator:get-company-id'

/** 시뮬레이터 창 preload 에 넘기는 회사 id 인자 접두사 (electron/preload.cjs 와 같아야 한다) */
const COMPANY_ID_ARG_PREFIX = '--simulator-company='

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

/** 배포 exe 의 userData 폴더 이름 (%APPDATA% 아래). 개발용 `electron .` 과 캐시 폴더를 나눠 같은 PC 에서 함께 켜도 캐시 잠금이 충돌하지 않는다 */
const PACKAGED_USER_DATA_DIR = 'Factory Simulator'

if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), PACKAGED_USER_DATA_DIR))

for (const flag of DISABLE_BACKGROUND_THROTTLE_SWITCHES) {
  app.commandLine.appendSwitch(flag)
}

let mainWindow = null
let loginWindow = null
/** 저장 확인을 마쳤거나 로그인 복귀처럼 프로그램이 창을 닫을 때 true */
let allowMainWindowClose = false
/** 렌더러의 저장 확인 대화상자가 열려 있는 동안 닫기 IPC를 한 번만 보낸다 */
let closePromptPending = false
let splash = null

/** 현재 시뮬레이터 창에 전달된 회사 id. 로그인 화면에서는 null */
let activeCompanyId = null

/** 숨은 시뮬레이터 창을 로딩 중이면 true */
let workspaceOpening = false

/** 로그인↔시뮬레이터 전환 중이면 true. 창이 잠깐 없어도 앱이 종료되지 않게 한다 */
let transitioning = false

/** 시뮬레이션이 실행 중일 때 쓰는 prevent-app-suspension 토큰. 없으면 null. */
let powerSaveId = null

/** 시뮬레이션이 재생 중이면 OS가 앱을 절전하지 않게 한다. 창이 닫히거나 정지면 해제한다. */
function setSimulationPowerSave(enabled) {
  if (enabled) {
    if (powerSaveId === null) powerSaveId = powerSaveBlocker.start('prevent-app-suspension')
    return
  }

  if (powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
    powerSaveBlocker.stop(powerSaveId)
  }
  powerSaveId = null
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

function senderWindow(event) {
  if (isFromWindow(event, mainWindow)) return mainWindow
  if (isFromWindow(event, loginWindow)) return loginWindow
  return null
}

function visibleWindow() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) return mainWindow
  if (loginWindow && !loginWindow.isDestroyed() && loginWindow.isVisible()) return loginWindow
  if (splash && !splash.isDestroyed()) return splash
  return null
}

function closeWindow(window) {
  if (window && !window.isDestroyed()) window.close()
}

function requestRendererClose(window, reason) {
  if (closePromptPending) return
  if (!window || window.isDestroyed() || !window.webContents || window.webContents.isDestroyed()) {
    allowMainWindowClose = true
    if (reason === 'quit') app.quit()
    return
  }
  closePromptPending = true
  window.webContents.send(CLOSE_REQUESTED_CHANNEL, reason === 'close' ? 'close' : 'quit')
}

function closeWindowWithoutPrompt(window) {
  if (!window || window.isDestroyed()) return
  allowMainWindowClose = true
  closePromptPending = false
  window.close()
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

let painted = false
let rendererReady = false
let revealed = false
let revealWaiters = []
let latestSplashProgress = { percent: 0, done: false }
let fallbackTimer = null
let fallbackHoldTimer = null

function clearReadyFallback() {
  if (fallbackTimer) {
    clearTimeout(fallbackTimer)
    fallbackTimer = null
  }
  if (fallbackHoldTimer) {
    clearTimeout(fallbackHoldTimer)
    fallbackHoldTimer = null
  }
}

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
    || status === 'INITIALIZING WORKSPACE'
    || status === 'PREPARING LOGIN SCREEN'
    || status === 'LOADING PROJECT DATA'
}

function sendProgressToSplash(payload) {
  if (latestSplashProgress.done || payload.done) {
    latestSplashProgress = {
      percent: 100,
      done: true,
      status: payload.status || latestSplashProgress.status || 'COMPLETE',
      detail: payload.detail || latestSplashProgress.detail || 'READY',
    }
  } else {
    latestSplashProgress = {
      percent: Math.max(latestSplashProgress.percent, payload.percent),
      done: false,
      status: payload.status || latestSplashProgress.status,
      detail: payload.detail || latestSplashProgress.detail,
    }
  }

  if (splash && !splash.isDestroyed() && !splash.webContents.isDestroyed()) {
    splash.webContents.send(PROGRESS_CHANNEL, latestSplashProgress)
  }
}

function scheduleReadyFallback(window) {
  clearReadyFallback()
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null
    if (revealed || mainWindow !== window) return

    // 실패 한도: 진행 바를 100%까지 보여 준 뒤 메인 창으로 넘긴다
    sendProgressToSplash({ percent: 100, done: true, status: 'COMPLETE', detail: 'SIMULATOR READY' })
    fallbackHoldTimer = setTimeout(() => {
      fallbackHoldTimer = null
      if (mainWindow === window) markRendererReady()
    }, SPLASH_COMPLETE_TRANSITION_MS + SPLASH_COMPLETE_HOLD_MS)
  }, MAIN_READY_FALLBACK_MS)
}

function resetRevealState() {
  painted = false
  rendererReady = false
  revealed = false
  revealWaiters = []
  latestSplashProgress = { percent: 0, done: false }
  clearReadyFallback()
}

function showSplash() {
  if (splash && !splash.isDestroyed()) {
    sendProgressToSplash(latestSplashProgress)
    if (!splash.isVisible()) {
      splash.show()
      splash.focus()
    }
    return splash
  }

  latestSplashProgress = { percent: 0, done: false }
  const window = createSplashWindow(loadRenderer, lockNavigation)
  splash = window
  window.webContents.on('did-finish-load', () => {
    if (splash === window) sendProgressToSplash(latestSplashProgress)
  })
  window.once('closed', () => {
    if (splash === window) splash = null
  })
  return window
}

function closeSplash() {
  if (splash && !splash.isDestroyed()) splash.close()
}

/** 메인 창이 첫 페인트를 마치고 렌더러도 준비를 알렸을 때만 보여 주고 스플래시·로그인 창을 닫는다 */
function revealMainWindow() {
  if (revealed || !painted || !rendererReady || !mainWindow || mainWindow.isDestroyed()) return

  revealed = true
  workspaceOpening = false
  clearReadyFallback()
  mainWindow.show()
  mainWindow.focus()

  // 숨김 상태 로딩용으로 껐던 백그라운드 스로틀링을 원래대로 되돌린다
  mainWindow.webContents.setBackgroundThrottling(true)

  closeSplash()
  const login = loginWindow
  loginWindow = null
  closeWindow(login)

  for (const resolve of revealWaiters) resolve()
  revealWaiters = []
}

function markRendererReady() {
  if (rendererReady) return

  rendererReady = true
  revealMainWindow()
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
      status: 'PREPARING LOGIN SCREEN',
      detail: 'LOADING LOGIN WINDOW',
    })

    loadRenderer(window, { window: 'login' }).catch((error) => {
      finish(error)
    })
  })
}

async function createMainWindow() {
  if (!isCompanyId(activeCompanyId)) {
    throw new Error('Cannot open the simulator window without a company id')
  }
  allowMainWindowClose = false
  closePromptPending = false

  const isMac = process.platform === 'darwin'
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1280,
    minHeight: 640,
    show: false,
    title: 'Factory Simulator',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#0a0b0d',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? { trafficLightPosition: { x: TRAFFIC_LIGHT_X, y: TRAFFIC_LIGHT_Y } } : {}),
    titleBarOverlay: isMac
      ? { height: TITLE_BAR_OVERLAY_HEIGHT }
      : {
          color: TITLE_BAR_COLOR,
          symbolColor: TITLE_BAR_SYMBOL_COLOR,
          height: TITLE_BAR_OVERLAY_HEIGHT,
        },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`${COMPANY_ID_ARG_PREFIX}${activeCompanyId}`],
      // 포커스가 없거나 가려지거나, 스플래시 동안 숨겨져 있어도 프레임·타이머가 줄어들지 않게 한다
      backgroundThrottling: false,
    },
  })
  mainWindow = window

  lockNavigation(window)

  window.webContents.on('did-start-loading', () => {
    if (mainWindow !== window || revealed || latestSplashProgress.done) return
    if (!isBootstrapSplashStatus(latestSplashProgress.status)) return
    sendProgressToSplash({
      percent: 0,
      done: false,
      status: 'LOADING PROJECT DATA',
      detail: 'LOADING SIMULATOR',
    })
  })

  window.webContents.on('did-finish-load', () => {
    if (mainWindow !== window || revealed || latestSplashProgress.done) return
    if (!isBootstrapSplashStatus(latestSplashProgress.status)) return
    sendProgressToSplash({
      percent: 0,
      done: false,
      status: 'LOADING PROJECT DATA',
      detail: 'READING PROJECT SETTINGS',
    })
  })

  window.once('ready-to-show', () => {
    painted = true
    revealMainWindow()
    scheduleReadyFallback(window)
  })

  window.on('close', (event) => {
    if (allowMainWindowClose) {
      allowMainWindowClose = false
      return
    }
    if (!window.webContents || window.webContents.isDestroyed()) return
    event.preventDefault()
    requestRendererClose(window, 'close')
  })

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
    setSimulationPowerSave(false)
  })

  await loadRenderer(window, { companyId: activeCompanyId })
}

async function startWorkspace(companyId) {
  if (workspaceOpening && activeCompanyId === companyId) return
  if (revealed && mainWindow && !mainWindow.isDestroyed() && activeCompanyId === companyId) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    closeSplash()
    const login = loginWindow
    loginWindow = null
    closeWindow(login)
    return
  }

  transitioning = true
  workspaceOpening = true
  activeCompanyId = companyId
  resetRevealState()
  // 로그인 창은 메인 창이 준비되면 revealMainWindow 가 닫는다.
  // 프로젝트 매니저는 3D 워밍업 전에 띄우므로 두 번째 스플래시는 쓰지 않는다.

  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const previous = mainWindow
      mainWindow = null
      closeWindowWithoutPrompt(previous)
    }

    await createMainWindow()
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

async function returnToLogin() {
  if (transitioning) return
  if (loginWindow && !loginWindow.isDestroyed() && loginWindow.isVisible() && (!mainWindow || mainWindow.isDestroyed())) {
    loginWindow.focus()
    return
  }

  transitioning = true
  workspaceOpening = false
  activeCompanyId = null
  setSimulationPowerSave(false)
  clearReadyFallback()

  try {
    await createLoginWindowAndShow()

    if (mainWindow && !mainWindow.isDestroyed()) {
      const previous = mainWindow
      mainWindow = null
      closeWindowWithoutPrompt(previous)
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

  showSplash()
  sendProgressToSplash({
    percent: 0,
    done: false,
    status: 'INITIALIZING WORKSPACE',
    detail: 'STARTING APPLICATION',
  })
  createLoginWindowAndShow().catch((error) => {
    console.error('Failed to open the login window:', error)
    app.exit(1)
  })
}

ipcMain.handle(READY_CHANNEL, (event) => {
  if (!isFromWindow(event, mainWindow)) {
    throw new Error('Unauthorized renderer-ready request')
  }

  markRendererReady()
  if (revealed) return

  // 창이 실제로 보일 때 응답해서, 렌더러가 인트로를 숨은 창에서 시작하지 않게 한다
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
  const window = senderWindow(event)
  if (!window) {
    throw new Error('Unauthorized quit request')
  }
  allowMainWindowClose = true
  closePromptPending = false
  app.quit()
})

ipcMain.handle(ALLOW_CLOSE_CHANNEL, (event, reason) => {
  if (!isFromWindow(event, mainWindow)) {
    throw new Error('Unauthorized allow-close request')
  }
  closePromptPending = false
  allowMainWindowClose = true
  if (reason === 'close') {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close()
    return
  }
  app.quit()
})

ipcMain.handle(DISMISS_CLOSE_CHANNEL, (event) => {
  if (!isFromWindow(event, mainWindow)) {
    throw new Error('Unauthorized dismiss-close request')
  }
  closePromptPending = false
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

  window.setTitleBarOverlay({
    color: parseOverlayHex(options && options.color) ?? TITLE_BAR_COLOR,
    symbolColor: parseOverlayHex(options && options.symbolColor) ?? TITLE_BAR_SYMBOL_COLOR,
    height: TITLE_BAR_OVERLAY_HEIGHT,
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
  if (!isFromWindow(event, mainWindow)) return

  const parsed = parseSplashProgress(payload)
  if (!parsed) return

  sendProgressToSplash(parsed)
})

ipcMain.on(GET_PROGRESS_CHANNEL, (event) => {
  if (!isFromWindow(event, splash)) {
    event.returnValue = null
    return
  }

  event.returnValue = latestSplashProgress
})

ipcMain.on(POWER_SAVE_CHANNEL, (event, enabled) => {
  if (!isFromWindow(event, mainWindow)) return

  setSimulationPowerSave(Boolean(enabled))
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

ipcMain.handle(SWITCH_COMPANY_CHANNEL, async (event) => {
  if (!isFromWindow(event, mainWindow)) {
    throw new Error('Unauthorized switch-company request')
  }

  await returnToLogin()
})

ipcMain.on(GET_COMPANY_ID_CHANNEL, (event) => {
  if (!isFromWindow(event, mainWindow) && !isFromWindow(event, loginWindow)) {
    event.returnValue = null
    return
  }

  event.returnValue = isCompanyId(activeCompanyId) ? activeCompanyId : null
})

registerProjectIpc({
  ipcMain,
  isFromWindow,
  getMainWindow: () => mainWindow,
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
        { label: 'Save', accelerator: 'CmdOrCtrl+S', registerAccelerator: false, click: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('simulator:menu-save') } },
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
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]))
}

app.whenReady().then(() => {
  if (!hasInstanceLock) return

  installAppMenu()

  protocol.registerSource('simulator', {
    routes: [{
      match: { host: 'app' },
      source: { type: 'directory', root: path.join(app.getAppPath(), 'dist'), index: 'index.html' },
    }],
  })

  start()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) start()
  })
}).catch((error) => {
  console.error('Failed to initialize the simulator app:', error)
  app.exit(1)
})

app.on('before-quit', (event) => {
  if (allowMainWindowClose) return
  if (!mainWindow || mainWindow.isDestroyed()) return
  event.preventDefault()
  requestRendererClose(mainWindow, 'quit')
})

app.on('window-all-closed', () => {
  if (transitioning || workspaceOpening) return
  if (process.platform !== 'darwin') app.quit()
})
