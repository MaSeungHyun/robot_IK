const { contextBridge, ipcRenderer } = require('electron')

/** electron/main.cjs 의 READY_CHANNEL 과 같아야 한다 */
const READY_CHANNEL = 'simulator:renderer-ready'

/** electron/main.cjs 의 OVERLAY_CHANNEL 과 같아야 한다 */
const OVERLAY_CHANNEL = 'simulator:set-title-bar-overlay'

/** electron/main.cjs 의 RELOAD_CHANNEL 과 같아야 한다 */
const RELOAD_CHANNEL = 'simulator:reload-ignoring-cache'

contextBridge.exposeInMainWorld('electronApp', {
  /** 첫 화면 준비 완료를 알린다. 메인 창이 실제로 보이면 resolve 된다 */
  ready: () => ipcRenderer.invoke(READY_CHANNEL).then(() => undefined),
  /** 윈도우 버튼 색을 헤더와 맞춘다 */
  setTitleBarOverlay: (options) => ipcRenderer.invoke(OVERLAY_CHANNEL, options),
  /** 캐시를 무시하고 렌더러를 다시 불러온다 */
  reloadIgnoringCache: () => ipcRenderer.invoke(RELOAD_CHANNEL).then(() => undefined),
})
