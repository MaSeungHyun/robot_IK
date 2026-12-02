const { app, BrowserWindow } = require('electron')
const path = require('node:path')

/** 프로젝트 매니저 창 크기 (px) */
const MANAGER_SIZE = { width: 1280, height: 800 }

/** 헤더 높이 (px). src/index.css --titlebar-height 와 같아야 한다 */
const TITLE_BAR_HEIGHT = 32

const TITLE_BAR_OVERLAY_HEIGHT = TITLE_BAR_HEIGHT
const TITLE_BAR_COLOR = '#121417'
const TITLE_BAR_SYMBOL_COLOR = '#f2f5f6'
const TRAFFIC_LIGHT_SIZE = 12
const TRAFFIC_LIGHT_X = 16
const TRAFFIC_LIGHT_Y = Math.round((TITLE_BAR_OVERLAY_HEIGHT - TRAFFIC_LIGHT_SIZE) / 2)

/** 프로젝트 목록 전용 창. 같은 렌더러를 ?window=manager 로 재사용한다 */
function createManagerWindow(options = {}) {
  const isMac = process.platform === 'darwin'
  const companyId = typeof options.companyId === 'string' && options.companyId ? options.companyId : null
  const companyIdArgPrefix = typeof options.companyIdArgPrefix === 'string' && options.companyIdArgPrefix
    ? options.companyIdArgPrefix
    : '--simulator-company='
  return new BrowserWindow({
    width: MANAGER_SIZE.width,
    height: MANAGER_SIZE.height,
    minWidth: 1280,
    minHeight: 640,
    center: true,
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
      // 배포 빌드에서는 개발자 도구를 열 수 없다 (main.cjs DEVTOOLS_ENABLED 와 같다)
      devTools: !app.isPackaged,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: companyId ? [`${companyIdArgPrefix}${companyId}`] : [],
    },
  })
}

module.exports = { createManagerWindow, MANAGER_SIZE }
