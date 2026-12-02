const { app, BrowserWindow } = require('electron')
const path = require('node:path')

/** 로그인 창 크기 (px) */
const LOGIN_SIZE = { width: 880, height: 560 }

/** 헤더 높이 (px). src/index.css --titlebar-height 와 같아야 한다 */
const TITLE_BAR_HEIGHT = 32

/** 헤더 아래 테두리(1px). CSS 타이틀바 높이는 overlay + 1px */
const TITLE_BAR_BORDER = 1

/** 윈도우 버튼 오버레이 높이. Bridge와 같이 32px */
const TITLE_BAR_OVERLAY_HEIGHT = TITLE_BAR_HEIGHT

/** 타이틀바 배경(--titlebar-bg)과 맞춤 */
const TITLE_BAR_COLOR = '#121417'

/** 타이틀바 아이콘·글자(--titlebar-fg)와 맞춤 */
const TITLE_BAR_SYMBOL_COLOR = '#f2f5f6'

/** 맥 신호등 한 변 (px) */
const TRAFFIC_LIGHT_SIZE = 12

/** 맥 신호등 왼쪽 여백 (px) */
const TRAFFIC_LIGHT_X = 16

/** 맥 신호등을 헤더 콘텐츠 영역(테두리 제외) 세로 중앙에 둔다 */
const TRAFFIC_LIGHT_Y = Math.round((TITLE_BAR_OVERLAY_HEIGHT - TRAFFIC_LIGHT_SIZE) / 2)

/** 회사 로그인 전용 창. 같은 렌더러를 ?window=login 로 재사용한다 */
function createLoginWindow() {
  const isMac = process.platform === 'darwin'
  return new BrowserWindow({
    width: LOGIN_SIZE.width,
    height: LOGIN_SIZE.height,
    minWidth: LOGIN_SIZE.width,
    minHeight: LOGIN_SIZE.height,
    maxWidth: LOGIN_SIZE.width,
    maxHeight: LOGIN_SIZE.height,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    show: false,
    title: 'Factory Simulator',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: TITLE_BAR_COLOR,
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
    },
  })
}

module.exports = { createLoginWindow }
