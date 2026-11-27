const { contextBridge, ipcRenderer } = require('electron')

/** electron/main.cjs 의 READY_CHANNEL 과 같아야 한다 */
const READY_CHANNEL = 'simulator:renderer-ready'

/** electron/main.cjs 의 OVERLAY_CHANNEL 과 같아야 한다 */
const OVERLAY_CHANNEL = 'simulator:set-title-bar-overlay'

/** electron/main.cjs 의 RELOAD_CHANNEL 과 같아야 한다 */
const RELOAD_CHANNEL = 'simulator:reload-ignoring-cache'

/** electron/main.cjs 의 PROGRESS_CHANNEL 과 같아야 한다 */
const PROGRESS_CHANNEL = 'simulator:splash-progress'

/** electron/main.cjs 의 POWER_SAVE_CHANNEL 과 같아야 한다 */
const POWER_SAVE_CHANNEL = 'simulator:set-power-save'

function parseSplashProgress(payload) {
  if (!payload || typeof payload !== 'object') return null

  const raw = Number(payload.percent)
  if (!Number.isFinite(raw)) return null

  const done = Boolean(payload.done)
  const percent = Math.max(0, Math.min(100, raw))

  // 로딩이 끝나기 전에는 100%를 보여 주지 않는다
  return { percent: done ? 100 : Math.min(percent, 99), done }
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
  /** 스플래시 창이 메인 창의 진행률을 구독한다 */
  onSplashProgress: (callback) => {
    if (typeof callback !== 'function') return () => {}

    const handler = (_event, payload) => {
      const parsed = parseSplashProgress(payload)
      if (parsed) callback(parsed)
    }

    ipcRenderer.on(PROGRESS_CHANNEL, handler)
    return () => ipcRenderer.removeListener(PROGRESS_CHANNEL, handler)
  },
})
