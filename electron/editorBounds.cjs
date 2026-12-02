const fs = require('node:fs')
const path = require('node:path')
const { screen } = require('electron')

const FILE_NAME = 'editor-bounds.json'

/** 프로젝트별로 기억하는 창 크기 항목의 최대 개수. 넘으면 오래된 것부터 지운다 */
const MAX_PROJECT_ENTRIES = 60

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

/** 이미 열린 편집기와 겹치지 않게 위치를 (offset, offset) 만큼 옮긴다. 화면 밖으로 나가지 않게 보정한다 */
function cascadeEditorBounds(bounds, offset) {
  if (!isFiniteNumber(bounds.x) || !isFiniteNumber(bounds.y)) return bounds
  return clampToDisplay({ ...bounds, x: bounds.x + offset, y: bounds.y + offset })
}

function readRawBounds(userData) {
  try {
    const raw = JSON.parse(fs.readFileSync(boundsPath(userData), 'utf8'))
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

/**
 * 편집기 창 크기를 읽는다. key(프로젝트 이름)로 저장된 값이 있으면 그것을, 없으면 마지막으로 닫은 창의 값을 쓴다.
 * 예전 형식(프로젝트별 항목 없이 한 벌만 저장)도 그대로 읽힌다.
 */
function readEditorBounds(userData, key) {
  try {
    const all = readRawBounds(userData)
    const projects = all.projects && typeof all.projects === 'object' ? all.projects : {}
    const raw = key && projects[key] && typeof projects[key] === 'object' ? projects[key] : all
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

/** 창 크기를 프로젝트(key)별로 저장한다. 맨 위 값은 "마지막으로 쓴 창"으로 남겨 새 프로젝트의 기본값이 된다 */
function saveEditorBounds(userData, window, key) {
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
    const previous = readRawBounds(userData)
    const projects = previous.projects && typeof previous.projects === 'object' ? { ...previous.projects } : {}
    if (key) {
      delete projects[key]
      projects[key] = payload
      for (const oldKey of Object.keys(projects).slice(0, Math.max(0, Object.keys(projects).length - MAX_PROJECT_ENTRIES))) {
        delete projects[oldKey]
      }
    }
    fs.writeFileSync(boundsPath(userData), `${JSON.stringify({ ...payload, projects }, null, 2)}\n`, 'utf8')
  } catch (error) {
    console.warn('Failed to save editor window bounds:', error)
  }
}

module.exports = { DEFAULT_EDITOR_SIZE, readEditorBounds, saveEditorBounds, cascadeEditorBounds }
