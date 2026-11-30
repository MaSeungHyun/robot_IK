const { BrowserWindow } = require('electron')
const path = require('node:path')

/** 로그인 창 크기 (px) */
const LOGIN_SIZE = { width: 1040, height: 640, minWidth: 880, minHeight: 560 }

/** 헤더 높이 (px). src/index.css --titlebar-height 와 같아야 한다 */
const TITLE_BAR_HEIGHT = 44

/** 헤더 아래 테두리(1px). 오버레이가 이 줄을 가리지 않게 높이를 뺀다 */
const TITLE_BAR_BORDER = 1

/** 윈도우 버튼 오버레이 높이. 헤더 높이에서 테두리를 빼 버튼 아래 보더가 보이게 한다 */
const TITLE_BAR_OVERLAY_HEIGHT = TITLE_BAR_HEIGHT - TITLE_BAR_BORDER

/** 헤더 배경(--color-bg-primary)과 맞춤 */
const TITLE_BAR_COLOR = '#1b1c1f'

/** 헤더 아이콘·글자(--color-text-primary)와 맞춤 */
const TITLE_BAR_SYMBOL_COLOR = '#f0f0f0'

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
    minWidth: LOGIN_SIZE.minWidth,
    minHeight: LOGIN_SIZE.minHeight,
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
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
}

module.exports = { createLoginWindow }
