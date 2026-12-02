"use strict"

const fs = require("node:fs")
const path = require("node:path")
const crypto = require("node:crypto")
const { app, dialog, shell } = require("electron")

const SCHEMA_VERSION = 1
const RECENTS_LIMIT = 20
const SKIP_TEMPLATE_IDS = new Set(["factory-glb", "factory-glb-rail"])
const WINDOWS_RESERVED = new Set(["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"])

function ok(data) {
  return { ok: true, data }
}

function fail(error) {
  return { ok: false, error: error instanceof Error ? error.message : String(error) }
}

function simulatorRoot() {
  return path.join(app.getPath("documents"), "Grapicar", "Simulator")
}

function projectsRoot() {
  return path.join(simulatorRoot(), "Projects")
}

function recentsPath() {
  return path.join(simulatorRoot(), "recents.json")
}

function migrationPath() {
  return path.join(simulatorRoot(), "migration.json")
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

function writeJson(file, value) {
  const json = JSON.stringify(value, null, 2).replace(/\n/g, "\r\n") + "\r\n"
  ensureDir(path.dirname(file))
  fs.writeFileSync(file, json, { encoding: "utf8" })
}

function readJson(file) {
  const raw = fs.readFileSync(file, { encoding: "utf8" }).replace(/^\uFEFF/, "")
  return JSON.parse(raw)
}

function tryReadJson(file) {
  try {
    if (!fs.existsSync(file)) return null
    return readJson(file)
  } catch {
    return null
  }
}

function isCompanyId(value) {
  return value === "grapicar" || value === "hyundai-wia"
}

function sanitizeFolderName(name) {
  let value = String(name ?? "").trim()
  value = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/g, "")
  if (!value) value = "Project"
  if (WINDOWS_RESERVED.has(value.toUpperCase())) value = value + "-project"
  if (value.length > 80) value = value.slice(0, 80).replace(/[. ]+$/g, "")
  return value || "Project"
}

function uniqueDir(parent, base) {
  let name = base
  let n = 2
  while (fs.existsSync(path.join(parent, name))) {
    name = base + " " + n
    n += 1
  }
  return name
}

function findManifestFile(dir) {
  const preferred = path.join(dir, "project.json")
  if (fs.existsSync(preferred)) return preferred
  try {
    const match = fs.readdirSync(dir).find((entry) => entry.toLowerCase().endsWith(".gsim"))
    if (match) return path.join(dir, match)
  } catch {
    return null
  }
  return null
}

/** 서버 에셋 id·버전 규칙 (electron/serverClient.cjs SAFE_ID 와 같다) */
const ASSET_REF_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

const ASSET_SHA256 = /^[a-fA-F0-9]{64}$/
const ASSET_KEY_ID = /^\d{4}-(0[1-9]|1[0-2])$/

/** 프로젝트가 쓰는 서버 에셋 목록. 없거나 비면 undefined (기존 프로젝트와 호환) */
function asAssetRefs(value) {
  if (!Array.isArray(value)) return undefined
  const seen = new Set()
  const refs = []
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue
    if (!ASSET_REF_ID.test(String(entry.id)) || !ASSET_REF_ID.test(String(entry.version))) continue
    const key = entry.id + "@" + entry.version
    if (seen.has(key)) continue
    seen.add(key)
    const ref = { id: entry.id, version: entry.version }
    // 받은 파일의 평문 SHA-256 과 암호화 keyId (electron/serverClient.cjs meta.json). 열 때 다시 받아야 하는지 비교한다
    if (typeof entry.sha256 === "string" && ASSET_SHA256.test(entry.sha256)) ref.sha256 = entry.sha256.toLowerCase()
    if (typeof entry.keyId === "string" && ASSET_KEY_ID.test(entry.keyId)) ref.keyId = entry.keyId
    refs.push(ref)
  }
  return refs.length > 0 ? refs : undefined
}

/** 프로젝트 Assets/<id>@<version>/meta.json 에서 받은 파일 정보(sha256, keyId)를 읽는다 */
function downloadedAssetInfo(projectDir, ref) {
  const meta = tryReadJson(path.join(projectDir, "Assets", `${ref.id}@${ref.version}`, "meta.json"))
  if (!meta || meta.source !== "server" || meta.id !== ref.id || meta.version !== ref.version) return ref
  return { ...ref, sha256: meta.sha256, keyId: meta.keyId }
}

/** 장면 설비 settings.serverAsset 에서 쓰는 서버 에셋 목록을 모은다. projectDir 가 있으면 받은 파일의 sha256·keyId 도 넣는다 */
function sceneAssetRefs(scene, projectDir) {
  const refs = Array.isArray(scene?.equipment)
    ? scene.equipment.map((entry) => entry?.settings?.serverAsset).filter(Boolean)
    : []
  const list = asAssetRefs(refs)
  return list && projectDir ? asAssetRefs(list.map((ref) => downloadedAssetInfo(projectDir, ref))) : list
}

function asManifest(value, fallbackName) {
  if (!value || typeof value !== "object") return null
  const name = typeof value.name === "string" && value.name.trim() ? value.name.trim() : fallbackName
  const id = typeof value.id === "string" && value.id ? value.id : crypto.randomUUID()
  const mainScene = typeof value.mainScene === "string" && value.mainScene ? value.mainScene : path.join("Scenes", "main.json")
  const createdAt = typeof value.createdAt === "string" ? value.createdAt : new Date().toISOString()
  const updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : createdAt
  const manifest = {
    schemaVersion: Number(value.schemaVersion) || SCHEMA_VERSION,
    id,
    name,
    createdAt,
    updatedAt,
    mainScene: mainScene.replace(/\\/g, "/"),
  }
  if (isCompanyId(value.companyId)) manifest.companyId = value.companyId
  if (typeof value.sourceTemplateId === "string" && value.sourceTemplateId) manifest.sourceTemplateId = value.sourceTemplateId
  if (typeof value.thumbnail === "string" && value.thumbnail) manifest.thumbnail = value.thumbnail
  const assets = asAssetRefs(value.assets)
  if (assets) manifest.assets = assets
  return manifest
}

function readProject(dir) {
  const manifestFile = findManifestFile(dir)
  if (!manifestFile) return null
  const manifest = asManifest(tryReadJson(manifestFile), path.basename(dir))
  if (!manifest) return null
  return { path: dir, manifest, manifestFile }
}

function sceneFileOf(project) {
  return path.resolve(project.path, project.manifest.mainScene)
}

function blankScene(name) {
  return {
    id: "blank",
    name,
    description: "빈 프로젝트",
    equipment: [],
  }
}

function loadRecents() {
  const data = tryReadJson(recentsPath())
  const list = Array.isArray(data?.paths) ? data.paths : []
  return list
    .filter((entry) => entry && typeof entry.path === "string")
    .map((entry) => ({ path: path.resolve(entry.path), openedAt: typeof entry.openedAt === "string" ? entry.openedAt : new Date().toISOString() }))
}

function saveRecents(list) {
  writeJson(recentsPath(), { paths: list.slice(0, RECENTS_LIMIT) })
}

function touchRecent(projectPath) {
  const resolved = path.resolve(projectPath)
  const next = [{ path: resolved, openedAt: new Date().toISOString() }, ...loadRecents().filter((entry) => path.resolve(entry.path) !== resolved)]
  saveRecents(next)
  return next
}

function removeRecent(projectPath) {
  const resolved = path.resolve(projectPath)
  const next = loadRecents().filter((entry) => path.resolve(entry.path) !== resolved)
  saveRecents(next)
  return next
}

function samePath(a, b) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
}

const THUMBNAIL_MAX_BYTES = 512 * 1024
const THUMBNAIL_WEBP = "thumbnail.webp"
/** 저장할 때 장면 둘레를 돌며 찍은 호버용 이미지(가로로 이은 스프라이트) */
const TURNTABLE_WEBP = "turntable.webp"
const TURNTABLE_MAX_BYTES = 1024 * 1024
const THUMBNAIL_PNG = "thumbnail.png"

const isPng = (buf) => buf.length >= 8 && buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
const isWebp = (buf) => buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP"

function readThumbnailFile(file, mime, valid, maxBytes = THUMBNAIL_MAX_BYTES) {
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size < 8 || stat.size > maxBytes) return undefined
    const buf = fs.readFileSync(file)
    if (!valid(buf)) return undefined
    return `data:${mime};base64,` + buf.toString("base64")
  } catch {
    return undefined
  }
}

/** 저장할 때 만든 thumbnail.webp 를 우선하고, 이전 방식의 thumbnail.png 도 계속 읽는다. */
function readThumbnail(dir) {
  return (
    readThumbnailFile(path.join(dir, THUMBNAIL_WEBP), "image/webp", isWebp) ??
    readThumbnailFile(path.join(dir, THUMBNAIL_PNG), "image/png", isPng)
  )
}

/** 렌더러가 만든 WebP 썸네일을 프로젝트 폴더 안 고정 파일명으로 쓴다. 잘못된 데이터는 무시하고, 실패해도 저장은 막지 않는다. */
function writeThumbnail(projectDir, data, name = THUMBNAIL_WEBP, maxBytes = THUMBNAIL_MAX_BYTES) {
  if (!data) return
  try {
    const buf = Buffer.from(data)
    if (buf.length > maxBytes || !isWebp(buf)) return
    const file = path.join(projectDir, name)
    const temp = file + ".tmp"
    fs.writeFileSync(temp, buf)
    fs.renameSync(temp, file)
  } catch (error) {
    console.warn("Failed to write project thumbnail:", error)
  }
}

function summarize(project) {
  return {
    path: project.path,
    name: project.manifest.name,
    id: project.manifest.id,
    companyId: project.manifest.companyId ?? null,
    sourceTemplateId: project.manifest.sourceTemplateId ?? null,
    createdAt: project.manifest.createdAt,
    updatedAt: project.manifest.updatedAt,
    mainScene: project.manifest.mainScene,
    thumbnail: readThumbnail(project.path),
    hasTurntable: fs.existsSync(path.join(project.path, TURNTABLE_WEBP)),
  }
}

function listKnownProjects() {
  const projects = listProjects()
  const seen = new Set(projects.map((entry) => path.resolve(entry.path).toLowerCase()))
  for (const recent of listRecents()) {
    const key = path.resolve(recent.path).toLowerCase()
    if (seen.has(key)) continue
    projects.push(recent)
    seen.add(key)
  }
  projects.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  return projects
}

function listProjects() {
  ensureDir(projectsRoot())
  const entries = fs.readdirSync(projectsRoot(), { withFileTypes: true })
  const projects = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const project = readProject(path.join(projectsRoot(), entry.name))
    if (project) projects.push(summarize(project))
  }
  projects.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  return projects
}

function listRecents() {
  const recents = loadRecents()
  const valid = []
  const kept = []
  for (const entry of recents) {
    const project = readProject(entry.path)
    if (!project) continue
    kept.push(entry)
    valid.push({ ...summarize(project), openedAt: entry.openedAt })
  }
  if (kept.length !== recents.length) saveRecents(kept)
  return valid
}

function createProjectFolders(dir) {
  ensureDir(path.join(dir, "Scenes"))
  ensureDir(path.join(dir, "Assets"))
  ensureDir(path.join(dir, "Recordings"))
  ensureDir(path.join(dir, "Thumbnails"))
}

function writeProject(dir, manifest, scene) {
  createProjectFolders(dir)
  writeJson(path.join(dir, "project.json"), manifest)
  writeJson(path.resolve(dir, manifest.mainScene), scene)
}

function resolveCreateParent(directory) {
  if (directory == null || directory === "") {
    ensureDir(projectsRoot())
    return projectsRoot()
  }
  const parent = path.resolve(String(directory))
  if (!path.isAbsolute(parent)) throw new Error("올바른 위치를 선택해 주세요.")
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
    throw new Error("선택한 위치를 찾을 수 없습니다.")
  }
  return parent
}

const DUPLICATE_NAME_MESSAGE = "같은 이름의 프로젝트가 이미 있습니다."

/** 표시 이름이 이미 쓰이는지. 대소문자와 앞뒤 공백은 무시하고, exceptPath 의 프로젝트(자기 자신)는 제외한다. */
function projectNameTaken(displayName, exceptPath) {
  const key = displayName.trim().toLowerCase()
  const except = exceptPath ? path.resolve(exceptPath).toLowerCase() : null
  return listKnownProjects().some(
    (entry) => entry.name.trim().toLowerCase() === key && path.resolve(entry.path).toLowerCase() !== except,
  )
}

function createProject({ name, companyId, template, recordRecent = true, directory } = {}) {
  const parent = resolveCreateParent(directory)
  ensureDir(parent)
  const displayName = String(name ?? "").trim()
  if (!displayName) throw new Error("프로젝트 이름을 입력해 주세요.")
  if (projectNameTaken(displayName)) throw new Error(DUPLICATE_NAME_MESSAGE)
  const folder = uniqueDir(parent, sanitizeFolderName(displayName))
  const dir = path.join(parent, folder)
  const now = new Date().toISOString()
  const scene = template && typeof template === "object"
    ? { ...template, name: displayName }
    : blankScene(displayName)
  const manifest = asManifest({
    schemaVersion: SCHEMA_VERSION,
    id: crypto.randomUUID(),
    name: displayName,
    createdAt: now,
    updatedAt: now,
    companyId: isCompanyId(companyId) ? companyId : undefined,
    mainScene: "Scenes/main.json",
    sourceTemplateId: typeof scene.id === "string" && scene.id !== "blank" ? scene.id : undefined,
  }, displayName)
  writeProject(dir, manifest, scene)
  if (recordRecent) touchRecent(dir)
  return { ...summarize({ path: dir, manifest }), scene }
}

function openProject(projectPath) {
  const project = readProject(path.resolve(String(projectPath)))
  if (!project) throw new Error("프로젝트 파일을 찾을 수 없습니다.")
  const file = sceneFileOf(project)
  const scene = tryReadJson(file) ?? blankScene(project.manifest.name)
  if (!scene || !Array.isArray(scene.equipment)) throw new Error("장면 파일이 올바르지 않습니다.")
  touchRecent(project.path)
  return { ...summarize(project), scene, manifest: project.manifest }
}

/** 호버할 때 읽는 턴테이블 스프라이트(data URL). 없거나 잘못됐으면 null */
function readTurntable(projectPath) {
  const project = readProject(path.resolve(String(projectPath)))
  if (!project) return null
  return readThumbnailFile(path.join(project.path, TURNTABLE_WEBP), "image/webp", isWebp, TURNTABLE_MAX_BYTES) ?? null
}

function saveProject(projectPath, scene, thumbnail, turntable) {
  const project = readProject(path.resolve(String(projectPath)))
  if (!project) throw new Error("프로젝트 파일을 찾을 수 없습니다.")
  if (!scene || typeof scene !== "object" || !Array.isArray(scene.equipment)) {
    throw new Error("저장할 장면 데이터가 올바르지 않습니다.")
  }
  const manifest = { ...project.manifest, updatedAt: new Date().toISOString() }
  // 장면에 배치된 서버 에셋(settings.serverAsset)을 manifest.assets 로 기록한다. 없으면 필드를 뺀다
  const assets = sceneAssetRefs(scene, project.path)
  if (assets) manifest.assets = assets
  else delete manifest.assets
  writeJson(path.join(project.path, "project.json"), manifest)
  writeJson(sceneFileOf({ ...project, manifest }), scene)
  writeThumbnail(project.path, thumbnail)
  writeThumbnail(project.path, turntable, TURNTABLE_WEBP, TURNTABLE_MAX_BYTES)
  touchRecent(project.path)
  return summarize({ path: project.path, manifest })
}

function revealProject(projectPath) {
  const project = readProject(path.resolve(String(projectPath)))
  if (!project) throw new Error("프로젝트 파일을 찾을 수 없습니다.")
  const result = shell.showItemInFolder(project.manifestFile)
  return { revealed: result }
}

async function pickProject(browserWindow) {
  const result = await dialog.showOpenDialog(browserWindow, {
    title: "프로젝트 폴더 열기",
    defaultPath: projectsRoot(),
    properties: ["openDirectory"],
  })
  if (result.canceled || !result.filePaths[0]) return null
  return openProject(result.filePaths[0])
}

function deleteProject(projectPath) {
  const project = readProject(path.resolve(String(projectPath)))
  if (!project) throw new Error("프로젝트 파일을 찾을 수 없습니다.")
  const root = path.resolve(projectsRoot())
  const dir = path.resolve(project.path)
  const inRoot = dir !== root && (dir.startsWith(root + path.sep) || samePath(path.dirname(dir), root))
  const inRecents = loadRecents().some((entry) => samePath(entry.path, dir))
  if (!inRoot && !inRecents) {
    throw new Error("등록된 프로젝트만 삭제할 수 있습니다.")
  }
  fs.rmSync(dir, { recursive: true, force: false })
  removeRecent(dir)
  return { path: dir }
}

function renameProject(projectPath, name) {
  const displayName = String(name ?? "").trim()
  if (!displayName) throw new Error("프로젝트 이름을 입력해 주세요.")
  const project = readProject(path.resolve(String(projectPath)))
  if (!project) throw new Error("프로젝트 파일을 찾을 수 없습니다.")
  if (projectNameTaken(displayName, project.path)) throw new Error(DUPLICATE_NAME_MESSAGE)
  const manifest = { ...project.manifest, name: displayName, updatedAt: new Date().toISOString() }
  writeJson(path.join(project.path, "project.json"), manifest)
  const parent = path.dirname(project.path)
  const folderName = sanitizeFolderName(displayName)
  const sameFolder = folderName.toLowerCase() === path.basename(project.path).toLowerCase()
  if (!sameFolder) {
    const nextDir = path.join(parent, uniqueDir(parent, folderName))
    fs.renameSync(project.path, nextDir)
    removeRecent(project.path)
    touchRecent(nextDir)
    return summarize({ path: nextDir, manifest })
  }
  touchRecent(project.path)
  return summarize({ path: project.path, manifest })
}

function migrateTemplates({ templates, companyId }) {
  ensureDir(projectsRoot())
  const flag = tryReadJson(migrationPath()) ?? { schemaVersion: SCHEMA_VERSION, migratedTemplateIds: [], skippedTemplateIds: [] }
  const migrated = new Set(Array.isArray(flag.migratedTemplateIds) ? flag.migratedTemplateIds : [])
  const skipped = new Set(Array.isArray(flag.skippedTemplateIds) ? flag.skippedTemplateIds : [...SKIP_TEMPLATE_IDS])
  const created = []
  const skippedNow = []
  const list = Array.isArray(templates) ? templates : []
  for (const template of list) {
    if (!template || typeof template !== "object" || typeof template.id !== "string") continue
    if (SKIP_TEMPLATE_IDS.has(template.id)) {
      skipped.add(template.id)
      skippedNow.push({ id: template.id, reason: "built-in 04/05 는 자동 마이그레이션에서 건너뜁니다." })
      continue
    }
    if (migrated.has(template.id)) continue
    const name = typeof template.name === "string" && template.name.trim() ? template.name.trim() : template.id
    const existing = listProjects().find((entry) => entry.sourceTemplateId === template.id)
    if (existing) {
      migrated.add(template.id)
      continue
    }
    const project = createProject({ name, companyId, template, recordRecent: false })
    created.push(project)
    migrated.add(template.id)
  }
  const nextFlag = {
    schemaVersion: SCHEMA_VERSION,
    migratedTemplateIds: [...migrated],
    skippedTemplateIds: [...skipped],
    migratedAt: new Date().toISOString(),
  }
  writeJson(migrationPath(), nextFlag)
  return { created, skipped: skippedNow, root: simulatorRoot() }
}

function wrap(fn) {
  return async (...args) => {
    try {
      return ok(await fn(...args))
    } catch (error) {
      return fail(error)
    }
  }
}

/**
 * 서버 에셋 저장·복호화용 프로젝트 정보 { path, id, assets }.
 * id 는 매니페스트에 실제로 적힌 값만 쓴다 (asManifest 는 없으면 매번 새로 만들므로 AAD 에 쓸 수 없다). 없으면 id: null
 */
function readProjectInfo(projectPath) {
  try {
    const dir = path.resolve(String(projectPath))
    const manifestFile = findManifestFile(dir)
    if (!manifestFile) return null
    const raw = tryReadJson(manifestFile)
    if (!raw || typeof raw !== "object") return null
    return {
      path: dir,
      id: typeof raw.id === "string" && raw.id ? raw.id : null,
      assets: asAssetRefs(raw.assets) ?? [],
    }
  } catch {
    return null
  }
}

/** 매니페스트에 id 가 없으면 하나 만들어 기록하고 readProjectInfo 결과를 돌려준다 */
function ensureProjectId(projectPath) {
  const info = readProjectInfo(projectPath)
  if (!info || info.id) return info
  const manifestFile = findManifestFile(info.path)
  const raw = manifestFile ? tryReadJson(manifestFile) : null
  if (!raw) return info
  const id = crypto.randomUUID()
  writeJson(manifestFile, { ...raw, id })
  return { ...info, id }
}

/** 프로젝트 폴더의 매니페스트에서 표시 이름을 읽는다. 읽을 수 없으면 null */
function projectNameOf(projectPath) {
  try {
    const project = readProject(path.resolve(String(projectPath)))
    return project ? project.manifest.name : null
  } catch {
    return null
  }
}

const OPEN_PROJECT_MESSAGE = "편집기에서 열려 있는 프로젝트입니다. 편집기 창을 먼저 닫아 주세요."

function registerProjectIpc({ ipcMain, isFromWindow, getMainWindow, getWorkspaceWindows, isProjectOpen }) {
  const openInEditor = (projectPath) => typeof isProjectOpen === "function" && isProjectOpen(projectPath)
  const workspaceWindows = () => {
    if (typeof getWorkspaceWindows === "function") {
      return getWorkspaceWindows().filter((window) => window && !window.isDestroyed())
    }
    const main = typeof getMainWindow === "function" ? getMainWindow() : null
    return main && !main.isDestroyed() ? [main] : []
  }
  const fromWorkspace = (event) => workspaceWindows().some((window) => isFromWindow(event, window))
  const dialogWindow = (event) => workspaceWindows().find((window) => isFromWindow(event, window))

  const guard = (handler) => async (event, ...args) => {
    if (!fromWorkspace(event)) return fail(new Error("Unauthorized project request"))
    return handler(...args)
  }

  const guardEvent = (handler) => async (event, ...args) => {
    if (!fromWorkspace(event)) return fail(new Error("Unauthorized project request"))
    return handler(event, ...args)
  }

  ipcMain.handle("simulator:projects-root", guard(wrap(() => ({ root: simulatorRoot(), projects: projectsRoot() }))))
  ipcMain.handle("simulator:projects-list", guard(wrap(() => ({ projects: listKnownProjects(), recents: listRecents(), root: simulatorRoot(), projectsDir: projectsRoot() }))))
  ipcMain.handle("simulator:projects-create", guard(wrap((payload) => createProject(payload ?? {}))))
  ipcMain.handle("simulator:projects-open", guard(wrap((projectPath) => openProject(projectPath))))
  ipcMain.handle("simulator:projects-save", guard(wrap(({ path: projectPath, scene, thumbnail, turntable }) => saveProject(projectPath, scene, thumbnail, turntable))))
  ipcMain.handle("simulator:projects-turntable", guard(wrap((projectPath) => readTurntable(projectPath))))
  ipcMain.handle("simulator:projects-reveal", guard(wrap((projectPath) => revealProject(projectPath))))
  ipcMain.handle("simulator:projects-delete", guard(wrap((projectPath) => {
    if (openInEditor(projectPath)) throw new Error(OPEN_PROJECT_MESSAGE)
    return deleteProject(projectPath)
  })))
  ipcMain.handle("simulator:projects-rename", guard(wrap(({ path: projectPath, name }) => {
    if (openInEditor(projectPath)) throw new Error(OPEN_PROJECT_MESSAGE)
    return renameProject(projectPath, name)
  })))
  ipcMain.handle("simulator:projects-migrate", guard(wrap((payload) => migrateTemplates(payload ?? {}))))
  ipcMain.handle("simulator:projects-choose-location", guardEvent(async (event) => {
    try {
      const window = dialogWindow(event)
      ensureDir(projectsRoot())
      const result = await dialog.showOpenDialog(window, {
        title: "프로젝트 위치 선택",
        defaultPath: projectsRoot(),
        properties: ["openDirectory", "createDirectory"],
      })
      if (result.canceled || !result.filePaths[0]) return ok(null)
      return ok(result.filePaths[0])
    } catch (error) {
      return fail(error)
    }
  }))
  ipcMain.handle("simulator:projects-reveal-root", guard(wrap(() => {
    ensureDir(projectsRoot())
    shell.openPath(projectsRoot())
    return { revealed: true, path: projectsRoot() }
  })))
  ipcMain.handle("simulator:projects-pick", guardEvent(async (event) => {
    try {
      const data = await pickProject(dialogWindow(event))
      return ok(data)
    } catch (error) {
      return fail(error)
    }
  }))
}

module.exports = {
  registerProjectIpc,
  projectNameOf,
  readProjectInfo,
  ensureProjectId,
  simulatorRoot,
  SKIP_TEMPLATE_IDS,
}
