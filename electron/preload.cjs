const { contextBridge, ipcRenderer } = require('electron')

/** electron/main.cjs 의 READY_CHANNEL 과 같아야 한다 */
const READY_CHANNEL = 'simulator:renderer-ready'

/** electron/main.cjs 의 OVERLAY_CHANNEL 과 같아야 한다 */
const OVERLAY_CHANNEL = 'simulator:set-title-bar-overlay'

/** electron/main.cjs 의 RELOAD_CHANNEL 과 같아야 한다 */
const RELOAD_CHANNEL = 'simulator:reload-ignoring-cache'

/** electron/main.cjs 의 PROGRESS_CHANNEL 과 같아야 한다 */
const PROGRESS_CHANNEL = 'simulator:splash-progress'

/** electron/main.cjs 의 GET_PROGRESS_CHANNEL 과 같아야 한다 */
const GET_PROGRESS_CHANNEL = 'simulator:get-splash-progress'

/** electron/main.cjs 의 POWER_SAVE_CHANNEL 과 같아야 한다 */
const POWER_SAVE_CHANNEL = 'simulator:set-power-save'

/** electron/main.cjs 의 OPEN_WORKSPACE_CHANNEL 과 같아야 한다 */
const OPEN_WORKSPACE_CHANNEL = 'simulator:open-workspace'

/** electron/main.cjs 의 OPEN_PROJECT_WINDOW_CHANNEL 과 같아야 한다 */
const OPEN_PROJECT_WINDOW_CHANNEL = 'simulator:open-project-window'

/** electron/main.cjs 의 SWITCH_COMPANY_CHANNEL 과 같아야 한다 */
const SWITCH_COMPANY_CHANNEL = 'simulator:switch-company'

/** electron/main.cjs 의 GET_COMPANY_ID_CHANNEL 과 같아야 한다 */
const GET_COMPANY_ID_CHANNEL = 'simulator:get-company-id'

const MENU_SAVE_CHANNEL = 'simulator:menu-save'

const PROJECT_CHANNELS = {
  root: 'simulator:projects-root',
  list: 'simulator:projects-list',
  create: 'simulator:projects-create',
  open: 'simulator:projects-open',
  save: 'simulator:projects-save',
  readTurntable: 'simulator:projects-turntable',
  reveal: 'simulator:projects-reveal',
  delete: 'simulator:projects-delete',
  rename: 'simulator:projects-rename',
  migrate: 'simulator:projects-migrate',
  pick: 'simulator:projects-pick',
  chooseLocation: 'simulator:projects-choose-location',
  revealRoot: 'simulator:projects-reveal-root',
}

/** electron/serverClient.cjs 의 CHANNELS 와 같아야 한다 */
const SERVER_CHANNELS = {
  login: 'server:login',
  ping: 'server:ping',
  logout: 'server:logout',
  session: 'server:session',
  assetsList: 'server:assets-list',
  assetThumbnail: 'server:asset-thumbnail',
  assetDownload: 'server:asset-download',
  assetCacheStatus: 'server:asset-cache-status',
  assetDelete: 'server:asset-delete',
  assetsPrepare: 'server:assets-prepare',
  prepareProgress: 'server:assets-prepare-progress',
  downloadProgress: 'server:asset-download-progress',
}

const SET_TITLE_CHANNEL = 'simulator:set-window-title'

const WINDOW_MINIMIZE_CHANNEL = 'simulator:window-minimize'
const WINDOW_TOGGLE_MAXIMIZE_CHANNEL = 'simulator:window-toggle-maximize'
const WINDOW_CLOSE_CHANNEL = 'simulator:window-close'
const WINDOW_IS_MAXIMIZED_CHANNEL = 'simulator:window-is-maximized'
const WINDOW_MAXIMIZE_CHANGED_CHANNEL = 'simulator:window-maximize-changed'

const QUIT_CHANNEL = 'simulator:quit'

/** electron/main.cjs 의 CLOSE_REQUESTED_CHANNEL 과 같아야 한다 */
const CLOSE_REQUESTED_CHANNEL = 'simulator:close-requested'

/** electron/main.cjs 의 ALLOW_CLOSE_CHANNEL 과 같아야 한다 */
const ALLOW_CLOSE_CHANNEL = 'simulator:allow-close'

/** electron/main.cjs 의 DISMISS_CLOSE_CHANNEL 과 같아야 한다 */
const DISMISS_CLOSE_CHANNEL = 'simulator:dismiss-close'

/** electron/main.cjs 의 CLOSE_ACK_CHANNEL 과 같아야 한다 */
const CLOSE_ACK_CHANNEL = 'simulator:close-ack'

const GET_VERSION_CHANNEL = 'simulator:get-version'

/** electron/main.cjs 의 COMPANY_ID_ARG_PREFIX 와 같아야 한다 */
const COMPANY_ID_ARG_PREFIX = '--simulator-company='

/** electron/main.cjs 의 PROJECT_PATH_ARG_PREFIX 와 같아야 한다 */
const PROJECT_PATH_ARG_PREFIX = '--simulator-project='

/** electron/main.cjs 의 ASSET_SCOPE_ARG_PREFIX 와 같아야 한다 */
const ASSET_SCOPE_ARG_PREFIX = '--simulator-asset-scope='

function isCompanyId(value) {
  return value === 'grapicar' || value === 'hyundai-wia'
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

function readArgCompanyId() {
  const arg = process.argv.find((value) => typeof value === 'string' && value.startsWith(COMPANY_ID_ARG_PREFIX))
  if (!arg) return null
  const companyId = arg.slice(COMPANY_ID_ARG_PREFIX.length)
  return isCompanyId(companyId) ? companyId : null
}

function getCompanyId() {
  const fromArg = readArgCompanyId()
  if (fromArg) return fromArg

  try {
    const value = ipcRenderer.sendSync(GET_COMPANY_ID_CHANNEL)
    return isCompanyId(value) ? value : null
  } catch {
    return null
  }
}

/** 이 편집기 창의 서버 에셋 범위 토큰 (simulator-asset://project/<scope>/...). 편집기 창이 아니면 null */
function getAssetScope() {
  const arg = process.argv.find((value) => typeof value === 'string' && value.startsWith(ASSET_SCOPE_ARG_PREFIX))
  const value = arg ? arg.slice(ASSET_SCOPE_ARG_PREFIX.length) : ''
  return /^[a-f0-9]{32}$/.test(value) ? value : null
}

/** 페이지가 다시 불러질 때마다 preload 가 다시 실행된다. 리스너는 여기서 바로 달아, React 가 붙기 전의 닫기 요청도 받는다 */
let closeRequestedCallback = null
let pendingCloseReason = null

function closeReasonOf(value) {
  return value === 'close' ? 'close' : 'quit'
}

function deliverCloseRequested(reason) {
  const callback = closeRequestedCallback
  if (typeof callback !== 'function') return false
  ipcRenderer.send(CLOSE_ACK_CHANNEL)
  callback(reason)
  return true
}

ipcRenderer.on(CLOSE_REQUESTED_CHANNEL, (_event, reason) => {
  const value = closeReasonOf(reason)
  if (deliverCloseRequested(value)) return
  pendingCloseReason = value
})

function getPendingProjectPath() {
  const arg = process.argv.find((value) => typeof value === 'string' && value.startsWith(PROJECT_PATH_ARG_PREFIX))
  if (!arg) return null
  const encoded = arg.slice(PROJECT_PATH_ARG_PREFIX.length)
  if (!encoded) return null
  try {
    const decoded = decodeURIComponent(encoded)
    return decoded.trim() ? decoded : null
  } catch {
    return null
  }
}

contextBridge.exposeInMainWorld('electronApp', {
  /** 첫 화면 준비 완료를 알린다. 메인 창이 실제로 보이면 resolve 된다 */
  ready: () => ipcRenderer.invoke(READY_CHANNEL).then(() => undefined),
  /** 윈도우 버튼 색을 헤더와 맞춘다 */
  setTitleBarOverlay: (options) => ipcRenderer.invoke(OVERLAY_CHANNEL, options),
  /** 캐시를 무시하고 렌더러를 다시 불러온다 */
  reloadIgnoringCache: () => ipcRenderer.invoke(RELOAD_CHANNEL).then(() => undefined),
  /** 메인 프로세스의 process.platform. 맥 타이틀바 여백을 나눌 때 쓴다 */
  platform: process.platform,
  /** 메인 창의 실제 로딩 진행률을 스플래시 창에 전달한다 */
  reportSplashProgress: (payload) => {
    const parsed = parseSplashProgress(payload)
    if (!parsed) return
    ipcRenderer.send(PROGRESS_CHANNEL, parsed)
  },
  /** 시뮬레이션이 실행 중이면 OS 절전을 막는다 */
  setSimulationPowerSave: (enabled) => {
    ipcRenderer.send(POWER_SAVE_CHANNEL, Boolean(enabled))
  },
  /** 로그인 창에서 선택한 회사로 프로젝트 매니저 창을 연다 */
  openWorkspace: (companyId) => {
    if (!isCompanyId(companyId)) return Promise.reject(new Error('Invalid company id'))
    return ipcRenderer.invoke(OPEN_WORKSPACE_CHANNEL, companyId).then(() => undefined)
  },
  /** 매니저에서 선택한 프로젝트를 편집기 창으로 연다 */
  openProjectWindow: (projectPath) => {
    if (typeof projectPath !== 'string' || !projectPath.trim()) {
      return Promise.reject(new Error('Invalid project path'))
    }
    return ipcRenderer.invoke(OPEN_PROJECT_WINDOW_CHANNEL, projectPath).then(() => undefined)
  },
  /** 편집기 창이 열릴 때 메인 프로세스가 넘겨 준 프로젝트 경로 */
  pendingProjectPath: getPendingProjectPath(),
  /** 시뮬레이터 창을 닫고 로그인 창으로 돌아간다 */
  switchCompany: () => ipcRenderer.invoke(SWITCH_COMPANY_CHANNEL).then(() => undefined),
  /** 앱을 종료한다 */
  quit: () => ipcRenderer.invoke(QUIT_CHANNEL).then(() => undefined),
  /** 저장 확인 후 창을 닫거나 앱을 종료한다 */
  allowClose: (reason) => ipcRenderer.invoke(ALLOW_CLOSE_CHANNEL, reason === 'close' ? 'close' : 'quit').then(() => undefined),
  /** 저장 확인을 취소한다 */
  dismissClose: () => ipcRenderer.invoke(DISMISS_CLOSE_CHANNEL).then(() => undefined),
  /** 창 닫기(X) 또는 앱 종료 요청. 구독 전에 온 요청은 한 번 전달한다. 구독 해제 시 리스너를 떼어 중복 구독을 막는다 */
  onCloseRequested: (callback) => {
    if (typeof callback !== 'function') return () => {}
    closeRequestedCallback = callback
    if (pendingCloseReason) {
      const reason = pendingCloseReason
      pendingCloseReason = null
      deliverCloseRequested(reason)
    }
    return () => {
      if (closeRequestedCallback === callback) closeRequestedCallback = null
    }
  },
  /** 패키지 버전 */
  appVersion: (() => {
    try {
      const value = ipcRenderer.sendSync(GET_VERSION_CHANNEL)
      return typeof value === 'string' && value ? value : '0.0.0'
    } catch {
      return '0.0.0'
    }
  })(),
  /** 시뮬레이터 창의 회사 id. preload 인자 또는 메인 프로세스 세션에서 동기적으로 읽는다 */
  getCompanyId,
  projects: {
    root: () => ipcRenderer.invoke(PROJECT_CHANNELS.root),
    list: () => ipcRenderer.invoke(PROJECT_CHANNELS.list),
    create: (payload) => ipcRenderer.invoke(PROJECT_CHANNELS.create, payload),
    open: (projectPath) => ipcRenderer.invoke(PROJECT_CHANNELS.open, projectPath),
    save: (payload) => ipcRenderer.invoke(PROJECT_CHANNELS.save, payload),
    readTurntable: (projectPath) => ipcRenderer.invoke(PROJECT_CHANNELS.readTurntable, projectPath),
    reveal: (projectPath) => ipcRenderer.invoke(PROJECT_CHANNELS.reveal, projectPath),
    delete: (projectPath) => ipcRenderer.invoke(PROJECT_CHANNELS.delete, projectPath),
    rename: (payload) => ipcRenderer.invoke(PROJECT_CHANNELS.rename, payload),
    migrate: (payload) => ipcRenderer.invoke(PROJECT_CHANNELS.migrate, payload),
    pick: () => ipcRenderer.invoke(PROJECT_CHANNELS.pick),
    chooseLocation: () => ipcRenderer.invoke(PROJECT_CHANNELS.chooseLocation),
    revealRoot: () => ipcRenderer.invoke(PROJECT_CHANNELS.revealRoot),
  },
  /** Factory Simulator Server. 토큰은 메인 프로세스에만 있고 여기서는 계정·에셋 정보만 오간다 */
  server: {
    /** 받은 에셋 URL 에 넣는 이 창의 프로젝트 범위 토큰. 편집기 창이 아니면 null */
    assetScope: getAssetScope(),
    login: (payload) => ipcRenderer.invoke(SERVER_CHANNELS.login, {
      username: typeof payload?.username === 'string' ? payload.username : '',
      password: typeof payload?.password === 'string' ? payload.password : '',
    }),
    ping: () => ipcRenderer.invoke(SERVER_CHANNELS.ping),
    logout: () => ipcRenderer.invoke(SERVER_CHANNELS.logout),
    session: () => ipcRenderer.invoke(SERVER_CHANNELS.session),
    assetsList: () => ipcRenderer.invoke(SERVER_CHANNELS.assetsList),
    assetThumbnail: (payload) => ipcRenderer.invoke(SERVER_CHANNELS.assetThumbnail, {
      id: String(payload?.id ?? ''),
      version: String(payload?.version ?? ''),
      thumbnailRev: typeof payload?.thumbnailRev === 'string' ? payload.thumbnailRev : '',
    }),
    assetDownload: (payload) => ipcRenderer.invoke(SERVER_CHANNELS.assetDownload, { id: String(payload?.id ?? '') }),
    assetCacheStatus: () => ipcRenderer.invoke(SERVER_CHANNELS.assetCacheStatus),
    assetDelete: (payload) => ipcRenderer.invoke(SERVER_CHANNELS.assetDelete, {
      id: String(payload?.id ?? ''),
      version: String(payload?.version ?? ''),
    }),
    onDownloadProgress: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const handler = (_event, payload) => {
        if (payload && typeof payload === 'object') callback(payload)
      }
      ipcRenderer.on(SERVER_CHANNELS.downloadProgress, handler)
      return () => ipcRenderer.removeListener(SERVER_CHANNELS.downloadProgress, handler)
    },
    /** 프로젝트를 열 때 이 프로젝트가 쓰는 서버 에셋을 확인하고 없는 것을 받는다. refs 는 장면에 배치된 { id, version } */
    assetsPrepare: (payload) => ipcRenderer.invoke(SERVER_CHANNELS.assetsPrepare, {
      refs: Array.isArray(payload?.refs)
        ? payload.refs.slice(0, 200).map((ref) => ({ id: String(ref?.id ?? ''), version: String(ref?.version ?? '') }))
        : [],
    }),
    onPrepareProgress: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const handler = (_event, payload) => {
        if (payload && typeof payload === 'object') callback(payload)
      }
      ipcRenderer.on(SERVER_CHANNELS.prepareProgress, handler)
      return () => ipcRenderer.removeListener(SERVER_CHANNELS.prepareProgress, handler)
    },
  },
  setWindowTitle: (title) => ipcRenderer.invoke(SET_TITLE_CHANNEL, title),
  minimizeWindow: () => ipcRenderer.invoke(WINDOW_MINIMIZE_CHANNEL).then(() => undefined),
  toggleMaximizeWindow: () => ipcRenderer.invoke(WINDOW_TOGGLE_MAXIMIZE_CHANNEL).then((value) => Boolean(value)),
  closeWindow: () => ipcRenderer.invoke(WINDOW_CLOSE_CHANNEL).then(() => undefined),
  isWindowMaximized: () => ipcRenderer.invoke(WINDOW_IS_MAXIMIZED_CHANNEL).then((value) => Boolean(value)),
  onWindowMaximizeChange: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, value) => { callback(Boolean(value)) }
    ipcRenderer.on(WINDOW_MAXIMIZE_CHANGED_CHANNEL, handler)
    return () => ipcRenderer.removeListener(WINDOW_MAXIMIZE_CHANGED_CHANNEL, handler)
  },
  onMenuSave: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = () => { callback() }
    ipcRenderer.on(MENU_SAVE_CHANNEL, handler)
    return () => ipcRenderer.removeListener(MENU_SAVE_CHANNEL, handler)
  },
  /** 스플래시 창이 메인 창의 진행률을 구독한다 */
  onSplashProgress: (callback) => {
    if (typeof callback !== 'function') return () => {}

    const handler = (_event, payload) => {
      const parsed = parseSplashProgress(payload)
      if (parsed) callback(parsed)
    }

    ipcRenderer.on(PROGRESS_CHANNEL, handler)

    // 구독 전에 보낸 진행률을 놓치지 않도록, 메인 프로세스의 최신 값을 동기적으로 반영한다
    try {
      const latest = parseSplashProgress(ipcRenderer.sendSync(GET_PROGRESS_CHANNEL))
      if (latest) callback(latest)
    } catch {
      // 스플래시가 아니면 메인이 null 을 돌려주거나 채널이 없을 수 있다
    }

    return () => ipcRenderer.removeListener(PROGRESS_CHANNEL, handler)
  },
})
