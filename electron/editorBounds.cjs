const fs = require('node:fs')
const path = require('node:path')
const { screen } = require('electron')

const FILE_NAME = 'editor-bounds.json'

/** 저장된 값이 없을 때 쓰는 편집기 창 기본 크기 */
const DEFAULT_EDITOR_SIZE = { width: 1600, height: 900 }

function boundsPath(userData) {
  return path.join(userData, FILE_NAME)
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function defaultCentered(isMaximized = false) {
  try {
    const area = screen.getPrimaryDisplay().workArea
    const width = Math.min(DEFAULT_EDITOR_SIZE.width, area.width)
    const height = Math.min(DEFAULT_EDITOR_SIZE.height, area.height)
    return {
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height,
      isMaximized: Boolean(isMaximized),
    }
  } catch {
    return { ...DEFAULT_EDITOR_SIZE, isMaximized: Boolean(isMaximized) }
  }
}

function clampToDisplay(bounds) {
  try {
    const hasPosition = isFiniteNumber(bounds.x) && isFiniteNumber(bounds.y)
    const display = hasPosition
      ? screen.getDisplayMatching(bounds)
      : screen.getPrimaryDisplay()
    const area = display.workArea
    const width = Math.min(Math.max(400, Math.round(bounds.width)), area.width)
    const height = Math.min(Math.max(300, Math.round(bounds.height)), area.height)
    const x = hasPosition
      ? Math.min(Math.max(area.x, Math.round(bounds.x)), area.x + area.width - width)
      : area.x + Math.round((area.width - width) / 2)
    const y = hasPosition
      ? Math.min(Math.max(area.y, Math.round(bounds.y)), area.y + area.height - height)
      : area.y + Math.round((area.height - height) / 2)
    return { x, y, width, height, isMaximized: Boolean(bounds.isMaximized) }
  } catch {
    return defaultCentered(bounds && bounds.isMaximized)
  }
}

function readEditorBounds(userData) {
  try {
    const raw = JSON.parse(fs.readFileSync(boundsPath(userData), 'utf8'))
    if (!isFiniteNumber(raw.width) || !isFiniteNumber(raw.height)) return defaultCentered()
    const parsed = {
      width: raw.width,
      height: raw.height,
      isMaximized: Boolean(raw.isMaximized),
    }
    if (isFiniteNumber(raw.x) && isFiniteNumber(raw.y)) {
      parsed.x = raw.x
      parsed.y = raw.y
    }
    return clampToDisplay(parsed)
  } catch {
    return defaultCentered()
  }
}

function saveEditorBounds(userData, window) {
  if (!window || window.isDestroyed()) return
  try {
    const isMaximized = window.isMaximized()
    const bounds = typeof window.getNormalBounds === 'function' && isMaximized
      ? window.getNormalBounds()
      : window.getBounds()
    const payload = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized,
    }
    fs.writeFileSync(boundsPath(userData), `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  } catch (error) {
    console.warn('Failed to save editor window bounds:', error)
  }
}

module.exports = { DEFAULT_EDITOR_SIZE, readEditorBounds, saveEditorBounds }
