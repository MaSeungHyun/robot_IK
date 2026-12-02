"use strict"

/**
 * Factory Simulator Server 연동 (메인 프로세스 전용).
 * - 토큰은 메인 프로세스에만 두고 safeStorage 로 암호화해 Simulator 루트의 session.bin 에 저장한다.
 * - 렌더러에는 계정 정보와 에셋 목록·다운로드 상태만 넘긴다. 원본 바이트와 토큰은 넘기지 않는다.
 * - 받은 에셋은 프로젝트마다 따로 둔다: <프로젝트>/Assets/<assetId>@<version>/{model.bin, thumbnail.*, meta.json}
 *   다른 프로젝트에서 받은 에셋은 쓸 수 없고, 새 프로젝트는 다시 받아야 한다.
 * - model.bin 은 서버가 계정마다 내려 주는 키(POST/GET /api/assets/key)로 AES-256-GCM 암호화한다.
 *   AAD 에 프로젝트 id·에셋 id@버전·keyId 를 넣어, 다른 프로젝트로 복사하면 복호화에 실패한다.
 *   복호화는 simulator-asset:// 요청을 받을 때 메인 프로세스 메모리에서만 한다.
 * - 카탈로그 썸네일(민감하지 않음)은 전역 캐시 Cache/thumbnails/<company>/ 에 둔다.
 */

const fs = require("node:fs")
const fsp = require("node:fs/promises")
const path = require("node:path")
const crypto = require("node:crypto")
const { Readable, Transform } = require("node:stream")
const { pipeline } = require("node:stream/promises")
const { safeStorage } = require("electron")
const { simulatorRoot, readProjectInfo, ensureProjectId } = require("./projects.cjs")

/** 기본 서버 주소. FACTORY_SERVER_URL 환경 변수 또는 settings.json 의 serverUrl 로 바꿀 수 있다 */
const DEFAULT_SERVER_URL = "http://localhost:4000/api"

/** JSON 요청·다운로드 연결 제한 시간 (ms) */
const REQUEST_TIMEOUT_MS = 10000

/** 썸네일 최대 크기 (bytes) */
const THUMBNAIL_MAX_BYTES = 4 * 1024 * 1024

/** 다운로드 진행률 전송 간격 (ms) */
const PROGRESS_INTERVAL_MS = 100

const SESSION_FILE = "session.bin"
const ASSET_KEYS_FILE = "asset-keys.bin"
const SETTINGS_FILE = "settings.json"
/** 예전 회사별 공용 캐시. 더 이상 쓰지 않고 시작할 때 정리한다 */
const LEGACY_LIBRARY_DIR = "Library"
const LEGACY_THUMBNAIL_CACHE_DIR = ".thumbnails"
const CACHE_DIR = "Cache"
const THUMBNAIL_CACHE_DIR = "thumbnails"
/** 프로젝트 폴더 안 에셋 폴더 (projects.cjs createProjectFolders 와 같다) */
const PROJECT_ASSETS_DIR = "Assets"
const META_FILE = "meta.json"
/** 암호화한 모델. 평문 model.glb 는 디스크에 쓰지 않는다 */
const MODEL_FILE = "model.bin"
/** 렌더러가 요청하는 모델 이름 (프로토콜 URL). 디스크에는 없다 */
const MODEL_URL_FILE = "model.glb"

/** model.bin 형식: "GSAE" | 버전(1B) | IV(12B) | 암호문 | GCM 태그(16B) */
const ENC_MAGIC = Buffer.from("GSAE", "ascii")
const ENC_VERSION = 1
const ENC_IV_BYTES = 12
const ENC_TAG_BYTES = 16
const ENC_HEADER_BYTES = ENC_MAGIC.length + 1 + ENC_IV_BYTES

/** 서버 keyId 형식 (UTC 연-월) */
const KEY_ID = /^\d{4}-(0[1-9]|1[0-2])$/

/** 서버 회사 id → 앱 회사 id (src/types/company.ts CompanyId) */
const SERVER_COMPANY_MAP = {
  grapicar: "grapicar",
  wia: "hyundai-wia",
  "hyundai-wia": "hyundai-wia",
}

/** electron/preload.cjs SERVER_CHANNELS 와 같아야 한다 */
const CHANNELS = {
  login: "server:login",
  ping: "server:ping",
  logout: "server:logout",
  session: "server:session",
  assetsList: "server:assets-list",
  assetThumbnail: "server:asset-thumbnail",
  assetDownload: "server:asset-download",
  assetCacheStatus: "server:asset-cache-status",
  assetDelete: "server:asset-delete",
  assetsPrepare: "server:assets-prepare",
  prepareProgress: "server:assets-prepare-progress",
  downloadProgress: "server:asset-download-progress",
}

/** 서버 safe-id 와 같은 규칙. 폴더 이름으로 쓰므로 슬래시·선행 점 불가 */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

const THUMBNAIL_EXT_BY_TYPE = {
  "image/webp": ".webp",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
}

const THUMBNAIL_TYPE_BY_EXT = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
}

const MESSAGES = {
  unreachable: "서버에 연결할 수 없습니다. 서버가 켜져 있는지 확인해 주세요.",
  badCredentials: "아이디 또는 비밀번호가 올바르지 않습니다.",
  expired: "로그인이 만료되었습니다. 다시 로그인해 주세요.",
  loginRequired: "서버에 로그인되어 있지 않습니다.",
  notFound: "서버에서 이 에셋을 찾을 수 없습니다.",
  badResponse: "서버 응답이 올바르지 않습니다.",
  noProject: "프로젝트를 연 편집기에서만 서버 에셋을 받을 수 있습니다.",
  keyDenied: "서버가 이 계정의 에셋 키를 내려 주지 않았습니다. 권한을 확인해 주세요.",
  corrupted: "받은 파일이 서버 파일과 다릅니다. 다시 받아 주세요.",
}

class ServerError extends Error {
  constructor(code, message, status) {
    super(message)
    this.code = code
    this.status = status
  }
}

function ok(data) {
  return { ok: true, data }
}

function fail(error) {
  if (error instanceof ServerError) return { ok: false, error: error.message, code: error.code }
  return { ok: false, error: error instanceof Error ? error.message : String(error), code: "error" }
}

function isSafeId(value) {
  return typeof value === "string" && SAFE_ID.test(value)
}

function assertSafeId(value, label) {
  if (!isSafeId(value)) throw new ServerError("invalid", `${label} 값이 올바르지 않습니다.`)
  return value
}
// ---------- 설정 ----------

function settingsPath() {
  return path.join(simulatorRoot(), SETTINGS_FILE)
}

function readSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), "utf8").replace(/^\uFEFF/, "")
    const value = JSON.parse(raw)
    return value && typeof value === "object" ? value : {}
  } catch {
    return {}
  }
}

function normalizeServerUrl(value) {
  if (typeof value !== "string") return null
  const text = value.trim().replace(/\/+$/, "")
  if (!/^https?:\/\//i.test(text)) return null
  try {
    new URL(text)
    return text
  } catch {
    return null
  }
}

/** 환경 변수 > settings.json > 기본값 */
function serverUrl() {
  return normalizeServerUrl(process.env.FACTORY_SERVER_URL)
    ?? normalizeServerUrl(readSettings().serverUrl)
    ?? DEFAULT_SERVER_URL
}

// ---------- 세션 ----------

function sessionPath() {
  return path.join(simulatorRoot(), SESSION_FILE)
}

function isAccount(value) {
  return Boolean(
    value
    && typeof value === "object"
    && typeof value.id === "string"
    && typeof value.username === "string"
    && typeof value.companyId === "string",
  )
}

function cleanAccount(value) {
  return {
    id: value.id,
    username: value.username,
    companyId: value.companyId,
    displayName: typeof value.displayName === "string" ? value.displayName : null,
    allAssets: Boolean(value.allAssets),
  }
}

/** { token, account, serverUrl } 또는 null */
let session = null
let sessionLoaded = false
/** 이번 실행에서 /auth/me 로 확인했으면 true */
let sessionVerified = false
/** 동시에 들어온 세션 확인 요청을 하나로 묶는다 */
let sessionCheck = null

function canEncrypt() {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

function loadSessionFile() {
  if (!canEncrypt()) return null
  try {
    const file = sessionPath()
    if (!fs.existsSync(file)) return null
    const value = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
    if (!value || typeof value.token !== "string" || !isAccount(value.account)) return null
    const url = normalizeServerUrl(value.serverUrl)
    if (!url) return null
    return { token: value.token, account: cleanAccount(value.account), serverUrl: url }
  } catch {
    return null
  }
}

/** 암호화할 수 없으면 디스크에 쓰지 않고 이번 실행 동안만 메모리에 둔다 */
function saveSessionFile(value) {
  if (!canEncrypt()) return false
  try {
    const file = sessionPath()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(value)))
    fs.renameSync(tmp, file)
    return true
  } catch (error) {
    console.error("Failed to persist the server session:", error)
    return false
  }
}

function clearSession() {
  session = null
  sessionLoaded = true
  sessionVerified = false
  try {
    fs.rmSync(sessionPath(), { force: true })
  } catch {
    // 지우지 못해도 메모리 세션은 비웠다
  }
}

function toAppCompanyId(serverCompanyId) {
  return Object.prototype.hasOwnProperty.call(SERVER_COMPANY_MAP, serverCompanyId)
    ? SERVER_COMPANY_MAP[serverCompanyId]
    : null
}

/** 렌더러에 넘기는 세션. 토큰은 넣지 않는다 */
function publicSession() {
  if (!session) return null
  return {
    account: session.account,
    appCompanyId: toAppCompanyId(session.account.companyId),
    serverUrl: session.serverUrl,
    verified: sessionVerified,
    persisted: canEncrypt(),
  }
}

// ---------- HTTP ----------

async function request(pathname, { method = "GET", body, token, base, raw = false } = {}) {
  const url = (base ?? serverUrl()) + pathname
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let response
  try {
    const headers = { Accept: raw ? "*/*" : "application/json" }
    if (body !== undefined) headers["Content-Type"] = "application/json"
    if (token) headers.Authorization = `Bearer ${token}`
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch {
    clearTimeout(timer)
    throw new ServerError("unreachable", MESSAGES.unreachable)
  }

  if (!response.ok) {
    clearTimeout(timer)
    try { await response.body?.cancel() } catch { /* 본문은 쓰지 않는다 */ }
    if (response.status === 401) throw new ServerError("unauthorized", MESSAGES.expired, 401)
    if (response.status === 404) throw new ServerError("not-found", MESSAGES.notFound, 404)
    throw new ServerError("http", `서버 오류가 발생했습니다. (HTTP ${response.status})`, response.status)
  }

  if (raw) {
    // 헤더까지 받았으면 연결 제한 시간은 끝. 본문(대용량 GLB)은 제한하지 않는다
    clearTimeout(timer)
    return response
  }

  try {
    return await response.json()
  } catch {
    throw new ServerError("http", MESSAGES.badResponse)
  } finally {
    clearTimeout(timer)
  }
}

/** 토큰이 필요한 요청. 401 이면 세션을 지운다 */
async function authed(pathname, options = {}) {
  const current = await requireSession()
  try {
    return await request(pathname, { ...options, token: current.token, base: current.serverUrl })
  } catch (error) {
    if (error instanceof ServerError && error.code === "unauthorized") clearSession()
    throw error
  }
}

// ---------- 인증 ----------

async function login(payload) {
  const username = typeof payload?.username === "string" ? payload.username.trim() : ""
  const password = typeof payload?.password === "string" ? payload.password : ""
  if (!username || !password) throw new ServerError("invalid", "아이디와 비밀번호를 입력해 주세요.")

  const base = serverUrl()
  let result
  try {
    result = await request("/auth/login", { method: "POST", body: { username, password }, base })
  } catch (error) {
    // 401(틀린 비밀번호)과 400(형식 오류)은 모두 자격 증명 오류로 본다
    if (error instanceof ServerError && (error.status === 401 || error.status === 400)) {
      throw new ServerError("unauthorized", MESSAGES.badCredentials, error.status)
    }
    throw error
  }

  if (!result || typeof result.accessToken !== "string" || !isAccount(result.account)) {
    throw new ServerError("http", MESSAGES.badResponse)
  }
  const account = cleanAccount(result.account)
  if (!toAppCompanyId(account.companyId)) {
    throw new ServerError("unsupported-company", `이 계정의 회사(${account.companyId})는 아직 앱에서 지원하지 않습니다.`)
  }

  session = { token: result.accessToken, account, serverUrl: base }
  sessionLoaded = true
  sessionVerified = true
  saveSessionFile(session)
  return publicSession()
}

/** 서버가 응답하는지. 주소는 렌더러에 알리지 않는다 */
async function ping() {
  try {
    await request("/health")
    return true
  } catch {
    return false
  }
}

async function checkSession() {
  if (!sessionLoaded) {
    session = loadSessionFile()
    sessionLoaded = true
    sessionVerified = false
  }
  if (!session) return null

  // 서버 주소가 바뀌었으면 예전 토큰은 쓰지 않는다
  if (session.serverUrl !== serverUrl()) {
    clearSession()
    return null
  }

  if (!sessionVerified) {
    try {
      const account = await request("/auth/me", { token: session.token, base: session.serverUrl })
      if (!isAccount(account)) throw new ServerError("http", MESSAGES.badResponse)
      session = { ...session, account: cleanAccount(account) }
      sessionVerified = true
      saveSessionFile(session)
    } catch (error) {
      if (error instanceof ServerError && error.code === "unauthorized") {
        clearSession()
        return null
      }
      // 서버가 꺼져 있으면 저장된 계정만 돌려준다 (verified: false)
    }
  }
  return publicSession()
}

/** 저장된 세션을 읽고 서버에 확인한다. 동시에 부르면 같은 결과를 기다린다 */
function currentSession() {
  if (!sessionCheck) {
    sessionCheck = checkSession().finally(() => {
      sessionCheck = null
    })
  }
  return sessionCheck
}

async function requireSession() {
  await currentSession()
  if (!session) throw new ServerError("unauthorized", MESSAGES.loginRequired)
  return session
}

// ---------- 프로젝트 범위 ----------

/** IPC 를 보낸 편집기 창의 프로젝트 폴더 (main.cjs 가 넘긴다). 매니저·로그인 창이면 null */
let projectPathOfEvent = () => null
/** simulator-asset://project/<scope>/... 의 scope → 열린 편집기 창의 프로젝트 폴더. 없으면 null */
let projectPathOfScope = () => null

/** 프로젝트 폴더의 { path, id, assets }. 매니페스트가 없거나 id 가 없으면 null */
function projectAt(projectPath) {
  if (typeof projectPath !== "string" || !projectPath) return null
  const info = readProjectInfo(projectPath)
  return info && typeof info.id === "string" && info.id ? info : null
}

function projectAssetsRoot(project) {
  return path.join(project.path, PROJECT_ASSETS_DIR)
}

function projectAssetDir(project, id, version) {
  return path.join(projectAssetsRoot(project), assetDirName(id, version))
}

function isPathInside(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target))
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel)
}

// ---------- 에셋 키 ----------

/** { [accountId]: { [keyId]: { key: base64, expiresAt: ISO } } }. safeStorage 로 asset-keys.bin 에 둔다 */
let assetKeys = null

function assetKeysPath() {
  return path.join(simulatorRoot(), ASSET_KEYS_FILE)
}

function loadAssetKeys() {
  if (assetKeys) return assetKeys
  assetKeys = {}
  if (!canEncrypt()) return assetKeys
  try {
    const file = assetKeysPath()
    if (fs.existsSync(file)) {
      const value = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
      if (value && typeof value === "object" && !Array.isArray(value)) assetKeys = value
    }
  } catch {
    assetKeys = {}
  }
  return assetKeys
}

/** 암호화할 수 없으면 디스크에 쓰지 않고 이번 실행 동안만 메모리에 둔다 */
function saveAssetKeys() {
  if (!canEncrypt()) return
  try {
    const file = assetKeysPath()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(loadAssetKeys())))
    fs.renameSync(tmp, file)
  } catch (error) {
    console.error("Failed to persist the asset keys:", error)
  }
}

function clearAssetKeys() {
  assetKeys = {}
  try {
    fs.rmSync(assetKeysPath(), { force: true })
  } catch {
    // 지우지 못해도 메모리 키는 비웠다
  }
}

function forgetAssetKey(accountId, keyId) {
  const keys = loadAssetKeys()
  if (!keys[accountId]) return
  if (keyId) delete keys[accountId][keyId]
  else delete keys[accountId]
  saveAssetKeys()
}

/** 저장된 키. 없거나 만료(expiresAt)됐으면 null */
function cachedAssetKey(accountId, keyId) {
  const entry = loadAssetKeys()[accountId]?.[keyId]
  if (!entry || typeof entry.key !== "string") return null
  const expires = Date.parse(entry.expiresAt)
  if (!Number.isFinite(expires) || expires <= Date.now()) return null
  const key = Buffer.from(entry.key, "base64")
  return key.length === 32 ? key : null
}

/** 서버에서 키를 받는다. keyId 가 없으면 이번 달 키. 서버가 거절하면 저장된 키도 지운다 */
async function fetchAssetKey(keyId) {
  const current = await requireSession()
  let result
  try {
    result = await authed(keyId ? `/assets/key?keyId=${encodeURIComponent(keyId)}` : "/assets/key")
  } catch (error) {
    if (error instanceof ServerError && (error.status === 403 || error.status === 400 || error.code === "unauthorized")) {
      forgetAssetKey(current.account.id, keyId)
      throw new ServerError("key-denied", error.code === "unauthorized" ? MESSAGES.expired : MESSAGES.keyDenied, error.status)
    }
    throw error
  }
  const key = typeof result?.key === "string" ? Buffer.from(result.key, "base64") : null
  const expiresAt = typeof result?.expiresAt === "string" && Number.isFinite(Date.parse(result.expiresAt)) ? result.expiresAt : null
  if (!result || !KEY_ID.test(String(result.keyId)) || !key || key.length !== 32 || !expiresAt || (keyId && result.keyId !== keyId)) {
    throw new ServerError("http", MESSAGES.badResponse)
  }
  const keys = loadAssetKeys()
  keys[current.account.id] = { ...(keys[current.account.id] ?? {}), [result.keyId]: { key: result.key, expiresAt } }
  saveAssetKeys()
  return { keyId: result.keyId, key }
}

/** 복호화 키. 기간 안이면 저장된 키, 아니면 서버에서 다시 받는다 (로그인 필요, 거절되면 key-denied) */
async function assetKeyFor(accountId, keyId) {
  const current = await requireSession()
  if (current.account.id !== accountId) {
    throw new ServerError("key-denied", "다른 계정으로 받은 에셋입니다. 다시 받아 주세요.")
  }
  return cachedAssetKey(accountId, keyId) ?? (await fetchAssetKey(keyId)).key
}

/** GCM 추가 인증 데이터. 프로젝트·에셋·키가 하나라도 다르면 복호화에 실패한다 */
function assetAad(projectId, id, version, keyId) {
  return Buffer.from(["factory-simulator-asset/v1", projectId, `${id}@${version}`, keyId].join("\n"), "utf8")
}

function decryptModel(data, key, aad) {
  if (
    data.length < ENC_HEADER_BYTES + ENC_TAG_BYTES
    || !data.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)
    || data[ENC_MAGIC.length] !== ENC_VERSION
  ) {
    throw new ServerError("corrupted", MESSAGES.corrupted)
  }
  const iv = data.subarray(ENC_MAGIC.length + 1, ENC_HEADER_BYTES)
  const tag = data.subarray(data.length - ENC_TAG_BYTES)
  const body = data.subarray(ENC_HEADER_BYTES, data.length - ENC_TAG_BYTES)
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, { authTagLength: ENC_TAG_BYTES })
  decipher.setAAD(aad)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()])
}

// ---------- 에셋 ----------

/** 앱 EquipmentKind·프리셋 id 형식 (영문 소문자 시작, 영숫자·-) */
const KIND_ID = /^[A-Za-z][A-Za-z0-9-]{0,31}$/

function kindOf(value) {
  return typeof value === "string" && KIND_ID.test(value) ? value : "prop"
}

function presetOf(value) {
  return typeof value === "string" && KIND_ID.test(value) ? value : null
}

/** 썸네일 리비전 (서버 mtime ms). 캐시 파일 이름에 넣으므로 영숫자만 */
const THUMBNAIL_REV = /^[A-Za-z0-9]{1,64}$/
/** model.glb SHA-256 (hex) */
const FILE_REV = /^[a-fA-F0-9]{64}$/

function thumbnailRevOf(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return String(Math.trunc(value))
  return typeof value === "string" && THUMBNAIL_REV.test(value) ? value : null
}

function fileRevOf(value) {
  return typeof value === "string" && FILE_REV.test(value) ? value.toLowerCase() : null
}

function sanitizeAsset(value) {
  if (!value || typeof value !== "object" || !isSafeId(value.id) || !isSafeId(value.version)) return null
  return {
    id: value.id,
    name: typeof value.name === "string" && value.name.trim() ? value.name.trim() : value.id,
    category: typeof value.category === "string" ? value.category : "",
    kind: kindOf(value.kind),
    preset: presetOf(value.preset),
    version: value.version,
    sizeBytes: Number.isFinite(Number(value.sizeBytes)) ? Number(value.sizeBytes) : 0,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    thumbnailRev: thumbnailRevOf(value.thumbnailRev),
    fileRev: fileRevOf(value.fileRev),
  }
}

/** 카탈로그 썸네일 전역 캐시 (민감하지 않아 평문). Cache/thumbnails/<company>/ */
function thumbCacheDir(companyId) {
  return path.join(simulatorRoot(), CACHE_DIR, THUMBNAIL_CACHE_DIR, assertSafeId(companyId, "회사 id"))
}

function assetDirName(id, version) {
  return `${assertSafeId(id, "에셋 id")}@${assertSafeId(version, "에셋 버전")}`
}

async function listAssets(projectPath) {
  const current = await requireSession()
  const items = await authed("/assets")
  if (!Array.isArray(items)) throw new ServerError("http", MESSAGES.badResponse)
  const sanitized = items.map(sanitizeAsset).filter(Boolean)
  // 이 프로젝트에 받은 에셋 중 같은 버전에서 서버 썸네일·모델이 바뀐 것만 갈아끼운다
  const project = projectAt(projectPath)
  if (project) {
    await refreshProjectThumbnails(current.account.companyId, project, sanitized)
    await refreshProjectModels(current, project, sanitized)
  }
  return {
    companyId: current.account.companyId,
    items: sanitized,
  }
}

/** 이 프로젝트에서 쓸 수 있는 받은 에셋 meta. 다른 프로젝트·다른 계정으로 받은 폴더는 null */
function usableMeta(project, accountId, dir) {
  const meta = tryReadMeta(dir)
  if (!meta || meta.source !== "server" || !isSafeId(meta.id) || !isSafeId(meta.version)) return null
  if (path.basename(dir) !== `${meta.id}@${meta.version}`) return null
  if (meta.projectId !== project.id || meta.accountId !== accountId || !KEY_ID.test(String(meta.keyId))) return null
  return meta
}

async function readProjectAssets(project, accountId) {
  const root = projectAssetsRoot(project)
  let entries
  try {
    entries = await fsp.readdir(root, { withFileTypes: true })
  } catch {
    return []
  }

  const result = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue
    const assetPath = path.join(root, entry.name)
    const meta = usableMeta(project, accountId, assetPath)
    if (!meta) continue
    const modelFile = path.join(assetPath, MODEL_FILE)
    if (!fs.existsSync(modelFile)) continue
    result.push({
      id: meta.id,
      version: meta.version,
      name: typeof meta.name === "string" ? meta.name : meta.id,
      category: typeof meta.category === "string" ? meta.category : "",
      kind: kindOf(meta.kind),
      preset: presetOf(meta.preset),
      sizeBytes: Number(meta.sizeBytes) || 0,
      downloadedAt: typeof meta.downloadedAt === "string" ? meta.downloadedAt : "",
      sha256: fileRevOf(meta.sha256),
      keyId: meta.keyId,
      thumbnailRev: thumbnailRevOf(meta.thumbnailRev),
      thumbnail: typeof meta.thumbnail === "string" ? path.basename(meta.thumbnail) : null,
      path: assetPath,
      modelPath: modelFile,
    })
  }
  return result
}

/** 지금 편집기 프로젝트의 받은 에셋과 manifest.assets. 프로젝트가 없으면(매니저 창) 빈 목록 */
async function cacheStatus(projectPath) {
  const current = await requireSession()
  const project = projectAt(projectPath)
  if (!project) {
    return { companyId: current.account.companyId, root: null, projectId: null, assets: [], required: [] }
  }
  return {
    companyId: current.account.companyId,
    root: projectAssetsRoot(project),
    projectId: project.id,
    assets: await readProjectAssets(project, current.account.id),
    required: Array.isArray(project.assets) ? project.assets : [],
  }
}

/** 지금 열린 프로젝트의 Assets/<id>@<version> 폴더만 지운다. 경로가 그 밖으로 나가면 거절한다 */
async function deleteDownloadedAsset(payload, projectPath) {
  const current = await requireSession()
  const project = projectAt(projectPath)
  if (!project) throw new ServerError("no-project", MESSAGES.noProject)
  const id = assertSafeId(payload && payload.id, "에셋 id")
  const version = assertSafeId(payload && payload.version, "에셋 버전")
  const root = projectAssetsRoot(project)
  const dir = projectAssetDir(project, id, version)
  if (!isPathInside(root, dir) || path.basename(dir) !== assetDirName(id, version)) {
    throw new ServerError("invalid", "에셋 경로가 올바르지 않습니다.")
  }
  if (fs.existsSync(dir)) {
    const stat = await fsp.lstat(dir)
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new ServerError("invalid", "에셋 경로가 올바르지 않습니다.")
    }
    await fsp.rm(dir, { recursive: true, force: true })
  }
  return cacheStatus(projectPath)
}

function findFileWithExt(dir, base) {
  for (const ext of Object.keys(THUMBNAIL_TYPE_BY_EXT)) {
    const file = path.join(dir, base + ext)
    if (fs.existsSync(file)) return file
  }
  return null
}

function toDataUrl(file, data) {
  const type = THUMBNAIL_TYPE_BY_EXT[path.extname(file).toLowerCase()] ?? "application/octet-stream"
  return `data:${type};base64,${Buffer.from(data).toString("base64")}`
}

function cacheThumbStem(id, version, rev) {
  return rev ? `${id}@${version}.${rev}` : `${id}@${version}`
}

/** 이 에셋(같은 id@version)의 캐시 파일인지. 예전 `<id>@<version>.webp` 와 새 `<id>@<version>.<rev>.webp` 모두 */
function isThumbCacheFor(fileName, id, version) {
  const ext = path.extname(fileName).toLowerCase()
  if (!THUMBNAIL_TYPE_BY_EXT[ext]) return false
  const stem = path.basename(fileName, ext)
  const base = `${id}@${version}`
  return stem === base || stem.startsWith(`${base}.`)
}

function findRevCacheFile(cacheDir, id, version, rev) {
  if (!rev) return null
  return findFileWithExt(cacheDir, cacheThumbStem(id, version, rev))
}

function tryReadMeta(dir) {
  try {
    const raw = fs.readFileSync(path.join(dir, META_FILE), "utf8").replace(/^\uFEFF/, "")
    const meta = JSON.parse(raw)
    return meta && typeof meta === "object" ? meta : null
  } catch {
    return null
  }
}

async function writeJsonAtomic(file, value) {
  const json = JSON.stringify(value, null, 2).replace(/\n/g, "\r\n") + "\r\n"
  await writeFileAtomic(file, json, "utf8")
}

async function writeFileAtomic(file, data, encoding) {
  await fsp.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`
  if (encoding) await fsp.writeFile(tmp, data, encoding)
  else await fsp.writeFile(tmp, data)
  try {
    await renameWithRetry(tmp, file)
  } catch (error) {
    await fsp.rm(tmp, { force: true }).catch(() => {})
    throw error
  }
}

async function removeOtherThumbCaches(cacheDir, id, version, keepFile) {
  let entries
  try {
    entries = await fsp.readdir(cacheDir)
  } catch {
    return
  }
  const keep = keepFile ? path.basename(keepFile) : null
  await Promise.all(entries.map(async (entry) => {
    if (entry === keep || !isThumbCacheFor(entry, id, version)) return
    await fsp.rm(path.join(cacheDir, entry), { force: true }).catch(() => {})
  }))
}

async function writeThumbCache(cacheDir, id, version, rev, fetched) {
  if (!rev || !fetched) return null
  const file = path.join(cacheDir, cacheThumbStem(id, version, rev) + fetched.ext)
  try {
    await writeFileAtomic(file, fetched.data)
    await removeOtherThumbCaches(cacheDir, id, version, file)
    return file
  } catch (error) {
    console.error("Failed to cache the asset thumbnail:", error)
    return null
  }
}

async function replaceDownloadedThumbnail(dir, meta, fetched, rev) {
  const name = `thumbnail${fetched.ext}`
  await writeFileAtomic(path.join(dir, name), fetched.data)
  for (const ext of Object.keys(THUMBNAIL_TYPE_BY_EXT)) {
    if (ext === fetched.ext) continue
    const extra = path.join(dir, `thumbnail${ext}`)
    if (fs.existsSync(extra)) await fsp.rm(extra, { force: true }).catch(() => {})
  }
  const next = { ...meta, thumbnail: name, thumbnailRev: rev }
  await writeJsonAtomic(path.join(dir, META_FILE), next)
  return next
}

/** 이 프로젝트에 받은 에셋의 썸네일이 서버 리비전과 다르면 썸네일만 다시 받는다 */
async function refreshProjectThumbnails(companyId, project, items) {
  const cacheDir = thumbCacheDir(companyId)
  for (const item of items) {
    if (!item.thumbnailRev) continue
    const dir = projectAssetDir(project, item.id, item.version)
    const meta = tryReadMeta(dir)
    if (!meta || meta.source !== "server") continue
    if (thumbnailRevOf(meta.thumbnailRev) === item.thumbnailRev && findFileWithExt(dir, "thumbnail")) continue
    try {
      const cached = findRevCacheFile(cacheDir, item.id, item.version, item.thumbnailRev)
      const fetched = cached
        ? { ext: path.extname(cached).toLowerCase(), data: await fsp.readFile(cached) }
        : await fetchThumbnail(item.id)
      if (!fetched) continue
      await replaceDownloadedThumbnail(dir, meta, fetched, item.thumbnailRev)
      if (!cached) await writeThumbCache(cacheDir, item.id, item.version, item.thumbnailRev, fetched)
    } catch (error) {
      console.error("Failed to refresh the downloaded asset thumbnail:", error)
    }
  }
}

/** 이 프로젝트에 받은 에셋의 평문 해시(meta.sha256)가 서버 fileRev 와 다르면 같은 버전을 다시 받는다 */
async function refreshProjectModels(current, project, items) {
  for (const item of items) {
    if (!item.fileRev) continue
    const dir = projectAssetDir(project, item.id, item.version)
    const meta = usableMeta(project, current.account.id, dir)
    if (!meta || fileRevOf(meta.sha256) === item.fileRev) continue
    try {
      await downloadAsset({ id: item.id }, null, project.path)
    } catch (error) {
      console.error("Failed to refresh the downloaded asset model:", error)
    }
  }
}

/** 썸네일을 받아 { ext, data } 로 돌려준다. 서버에 없으면 null */
async function fetchThumbnail(id) {
  let response
  try {
    response = await authed(`/assets/${encodeURIComponent(id)}/thumbnail`, { raw: true })
  } catch (error) {
    if (error instanceof ServerError && error.code === "not-found") return null
    throw error
  }
  const type = String(response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
  const ext = THUMBNAIL_EXT_BY_TYPE[type] ?? ".webp"
  const data = Buffer.from(await response.arrayBuffer())
  if (data.length === 0 || data.length > THUMBNAIL_MAX_BYTES) return null
  return { ext, data }
}

async function assetThumbnail(payload, projectPath) {
  const current = await requireSession()
  const id = assertSafeId(payload?.id, "에셋 id")
  const version = assertSafeId(payload?.version, "에셋 버전")
  const rev = thumbnailRevOf(payload?.thumbnailRev)
  const cacheDir = thumbCacheDir(current.account.companyId)
  const project = projectAt(projectPath)
  const dir = project ? projectAssetDir(project, id, version) : null

  // 리비전이 있으면 그 리비전의 받은 폴더·전역 캐시만 쓰고, 없거나 다르면 서버에서 다시 받는다
  if (rev) {
    const meta = dir ? tryReadMeta(dir) : null
    if (meta && thumbnailRevOf(meta.thumbnailRev) === rev) {
      const file = findFileWithExt(dir, "thumbnail")
      if (file) return toDataUrl(file, await fsp.readFile(file))
    }
    const cached = findRevCacheFile(cacheDir, id, version, rev)
    if (cached) return toDataUrl(cached, await fsp.readFile(cached))
  }

  const fetched = await fetchThumbnail(id)
  if (!fetched) return null
  if (rev) {
    const cached = await writeThumbCache(cacheDir, id, version, rev, fetched)
    const meta = dir ? tryReadMeta(dir) : null
    if (meta && meta.source === "server") {
      try {
        await replaceDownloadedThumbnail(dir, meta, fetched, rev)
      } catch (error) {
        console.error("Failed to update the downloaded asset thumbnail:", error)
      }
    }
    return toDataUrl(cached ?? (cacheThumbStem(id, version, rev) + fetched.ext), fetched.data)
  }
  // 리비전이 없으면 디스크에 남기지 않는다 (버전만으로 캐시하면 다시 안 바뀐다)
  return `data:${THUMBNAIL_TYPE_BY_EXT[fetched.ext] ?? "image/webp"};base64,${fetched.data.toString("base64")}`
}

async function renameWithRetry(from, to) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fsp.rename(from, to)
      return
    } catch (error) {
      // 윈도우는 백신·인덱서가 파일을 잡고 있으면 잠깐 EPERM/EBUSY 가 난다
      if (attempt >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(error?.code)) throw error
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)))
    }
  }
}

/** 같은 프로젝트에서 같은 에셋을 동시에 받지 않도록 진행 중인 다운로드를 묶는다 */
const downloads = new Map()

async function downloadAsset(payload, sender, projectPath, options = {}) {
  const current = await requireSession()
  const id = assertSafeId(payload?.id, "에셋 id")
  // 매니페스트에 id 가 없던 예전 프로젝트는 여기서 한 번 기록한다 (AAD 에 들어가므로 바뀌면 안 된다)
  const project = typeof projectPath === "string" && projectPath ? ensureProjectId(projectPath) : null
  if (!project || !project.id) throw new ServerError("no-project", MESSAGES.noProject)
  const key = `${path.resolve(project.path).toLowerCase()}|${id}`
  if (downloads.has(key)) return downloads.get(key)

  const task = runDownload(current, project, id, sender, options.onProgress).finally(() => downloads.delete(key))
  downloads.set(key, task)
  return task
}

async function runDownload(current, project, id, sender, onProgress) {
  const companyId = current.account.companyId
  const item = sanitizeAsset(await authed(`/assets/${encodeURIComponent(id)}`))
  if (!item) throw new ServerError("http", MESSAGES.badResponse)
  // 다운로드마다 서버에 키를 확인한다. 권한이 없으면 여기서 멈춘다
  const { keyId, key } = await fetchAssetKey()

  const root = projectAssetsRoot(project)
  const name = assetDirName(item.id, item.version)
  const finalDir = path.join(root, name)
  const tmpDir = path.join(root, `.${name}.download-${crypto.randomBytes(4).toString("hex")}`)

  const send = (progress) => {
    if (typeof onProgress === "function") onProgress(progress)
    if (!sender || sender.isDestroyed()) return
    sender.send(CHANNELS.downloadProgress, { id: item.id, version: item.version, ...progress })
  }

  await fsp.mkdir(tmpDir, { recursive: true })
  try {
    let response
    try {
      response = await authed(`/assets/${encodeURIComponent(item.id)}/file`, { raw: true })
    } catch (error) {
      if (error instanceof ServerError && error.code === "not-found") {
        throw new ServerError("not-found", "서버에 이 에셋의 파일이 아직 올라와 있지 않습니다.", 404)
      }
      throw error
    }
    const total = Number(response.headers.get("content-length")) || item.sizeBytes || 0
    if (!response.body) throw new ServerError("http", MESSAGES.badResponse)

    let received = 0
    let lastSent = 0
    const hash = crypto.createHash("sha256")
    send({ received: 0, total, done: false })
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        received += chunk.length
        hash.update(chunk)
        const now = Date.now()
        if (now - lastSent >= PROGRESS_INTERVAL_MS) {
          lastSent = now
          send({ received, total, done: false })
        }
        callback(null, chunk)
      },
    })

    // 평문은 디스크에 닿지 않는다: 받는 스트림을 바로 AES-256-GCM 으로 암호화해 model.bin 에 쓴다
    const iv = crypto.randomBytes(ENC_IV_BYTES)
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, { authTagLength: ENC_TAG_BYTES })
    cipher.setAAD(assetAad(project.id, item.id, item.version, keyId))
    const modelFile = path.join(tmpDir, MODEL_FILE)
    await fsp.writeFile(modelFile, Buffer.concat([ENC_MAGIC, Buffer.from([ENC_VERSION]), iv]))
    await pipeline(Readable.fromWeb(response.body), counter, cipher, fs.createWriteStream(modelFile, { flags: "a" }))
    if (received === 0) throw new ServerError("http", "서버에서 받은 파일이 비어 있습니다.")
    await fsp.appendFile(modelFile, cipher.getAuthTag())
    const sha256 = hash.digest("hex")
    if (item.fileRev && sha256 !== item.fileRev) throw new ServerError("corrupted", MESSAGES.corrupted)

    // 썸네일은 실패해도 다운로드는 끝낸다. 리비전이 맞는 전역 캐시만 재사용한다
    let thumbnail = null
    try {
      const cacheDir = thumbCacheDir(companyId)
      const cachedThumb = item.thumbnailRev ? findRevCacheFile(cacheDir, item.id, item.version, item.thumbnailRev) : null
      const fetched = cachedThumb
        ? { ext: path.extname(cachedThumb).toLowerCase(), data: await fsp.readFile(cachedThumb) }
        : await fetchThumbnail(item.id)
      if (fetched) {
        thumbnail = `thumbnail${fetched.ext}`
        await fsp.writeFile(path.join(tmpDir, thumbnail), fetched.data)
        if (item.thumbnailRev && !cachedThumb) await writeThumbCache(cacheDir, item.id, item.version, item.thumbnailRev, fetched)
      }
    } catch (error) {
      console.error("Failed to save the asset thumbnail:", error)
    }

    const meta = {
      source: "server",
      id: item.id,
      name: item.name,
      category: item.category,
      kind: item.kind,
      preset: item.preset,
      version: item.version,
      sizeBytes: received,
      /** 평문 GLB 의 SHA-256 (서버 fileRev 와 같다) */
      sha256,
      updatedAt: item.updatedAt,
      downloadedAt: new Date().toISOString(),
      companyId,
      accountId: current.account.id,
      projectId: project.id,
      serverUrl: current.serverUrl,
      encryption: "aes-256-gcm",
      keyId,
      model: MODEL_FILE,
      thumbnail,
      thumbnailRev: item.thumbnailRev,
    }
    const json = JSON.stringify(meta, null, 2).replace(/\n/g, "\r\n") + "\r\n"
    await fsp.writeFile(path.join(tmpDir, META_FILE), json, "utf8")

    // 같은 버전을 다시 받으면 기존 폴더를 바꾼다. 다른 버전 폴더는 장면이 쓸 수 있어 남긴다
    await fsp.rm(finalDir, { recursive: true, force: true })
    await renameWithRetry(tmpDir, finalDir)

    send({ received, total: total || received, done: true })
    return {
      id: item.id,
      version: item.version,
      name: item.name,
      category: item.category,
      kind: item.kind,
      preset: item.preset,
      sizeBytes: received,
      downloadedAt: meta.downloadedAt,
      sha256,
      keyId,
      thumbnailRev: item.thumbnailRev,
      thumbnail,
      path: finalDir,
      modelPath: path.join(finalDir, MODEL_FILE),
    }
  } catch (error) {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
    send({ received: 0, total: 0, done: true, error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

// ---------- 프로젝트를 열 때 에셋 미리 받기 ----------

const PREPARE_MAX_REFS = 200

/** 요청에 담긴 { id, version } 목록. 형식이 틀린 항목은 버린다 */
function refsOf(value) {
  if (!Array.isArray(value)) return []
  const refs = []
  for (const entry of value) {
    if (entry && isSafeId(entry.id) && isSafeId(entry.version)) refs.push({ id: entry.id, version: entry.version, sha256: fileRevOf(entry.sha256) })
  }
  return refs
}

/**
 * 프로젝트를 열 때(스플래시) 이 프로젝트가 쓰는 서버 에셋(manifest.assets + 장면에 배치된 것)을 확인한다.
 * 각 에셋: 프로젝트 Assets 에 있는지, 해시가 서버(없으면 manifest)와 같은지, 키를 구할 수 있고 실제로 복호화되는지.
 * 없거나 바뀌었거나 깨졌으면 서버에서 받아 저장한다. 서버에 못 닿거나 로그인이 없거나 서버가 거절하면
 * 멈추지 않고 failed 로 돌려주며, 편집기는 기본 모델과 Download 패널의 안내로 그대로 열린다. 예외를 던지지 않는다.
 */
async function prepareProjectAssets(payload, sender, projectPath) {
  const project = projectAt(projectPath)
  const merged = new Map()
  for (const ref of [...(project && Array.isArray(project.assets) ? project.assets : []), ...refsOf(payload && payload.refs)]) {
    const key = `${ref.id}@${ref.version}`
    if (!merged.has(key) || (ref.sha256 && !merged.get(key).sha256)) merged.set(key, ref)
  }
  const refs = [...merged.values()].slice(0, PREPARE_MAX_REFS)
  const result = { state: "done", total: refs.length, ready: 0, downloaded: 0, failed: [] }
  if (!project || refs.length === 0) return { ...result, state: project ? "none" : "no-project" }

  const send = (progress) => {
    if (!sender || sender.isDestroyed()) return
    sender.send(CHANNELS.prepareProgress, progress)
  }
  const fail = (ref, reason, name) => result.failed.push({ id: ref.id, version: ref.version, reason, ...(name ? { name } : {}) })

  let current
  try {
    current = await requireSession()
  } catch {
    for (const ref of refs) fail(ref, "no-session")
    return { ...result, state: "no-session" }
  }

  // 서버 카탈로그. 닿지 않으면 로컬 확인만 하고 받지는 않는다
  let catalog = null
  let offline = false
  try {
    const items = await authed("/assets")
    if (!Array.isArray(items)) throw new ServerError("http", MESSAGES.badResponse)
    catalog = items.map(sanitizeAsset).filter(Boolean)
  } catch (error) {
    if (error instanceof ServerError && error.code === "unauthorized") {
      for (const ref of refs) fail(ref, "no-session")
      return { ...result, state: "no-session" }
    }
    offline = true
  }

  // 1단계: 각 에셋 상태 확인
  const todo = []
  let checked = 0
  for (const ref of refs) {
    send({ phase: "check", index: checked + 1, total: refs.length, id: ref.id })
    checked += 1
    const server = catalog ? catalog.find((item) => item.id === ref.id) : null
    const dir = projectAssetDir(project, ref.id, ref.version)
    const meta = usableMeta(project, current.account.id, dir)
    let state = "ok"
    const label = (server && server.name) || (meta && typeof meta.name === "string" ? meta.name : "")
    if (!meta || !fs.existsSync(path.join(dir, MODEL_FILE))) {
      state = "missing"
    } else {
      const expected = server && server.version === ref.version && server.fileRev ? server.fileRev : null
      if (expected && fileRevOf(meta.sha256) !== expected) {
        state = "outdated"
      } else {
        try {
          const key = await assetKeyFor(current.account.id, meta.keyId)
          const plain = decryptModel(await fsp.readFile(path.join(dir, MODEL_FILE)), key, assetAad(project.id, ref.id, ref.version, meta.keyId))
          if (crypto.createHash("sha256").update(plain).digest("hex") !== fileRevOf(meta.sha256)) state = "corrupt"
        } catch (error) {
          if (error instanceof ServerError && error.code === "unreachable") state = "key-offline"
          else if (error instanceof ServerError && error.code === "key-denied") state = "key-denied"
          else state = "corrupt"
        }
      }
    }
    if (state === "ok") result.ready += 1
    else if (state === "key-offline") fail(ref, "offline", label)
    else if (state === "key-denied") fail(ref, "key-denied", label)
    else if (offline) fail(ref, "offline", label)
    else if (!server) fail(ref, "not-on-server", label)
    else if (server.version !== ref.version) fail(ref, "version-changed", label)
    else todo.push({ ref, server })
  }

  // 2단계: 받아야 하는 것만 차례로 받는다
  let index = 0
  for (const { ref, server } of todo) {
    index += 1
    const base = { phase: "download", index, total: todo.length, id: ref.id, name: server.name }
    send({ ...base, received: 0, bytes: server.sizeBytes })
    try {
      await downloadAsset({ id: ref.id }, null, project.path, {
        onProgress: (progress) => send({ ...base, received: progress.received || 0, bytes: progress.total || server.sizeBytes }),
      })
      result.downloaded += 1
      result.ready += 1
    } catch (error) {
      if (error instanceof ServerError && (error.code === "key-denied" || error.code === "unauthorized")) fail(ref, "key-denied", server.name)
      else if (error instanceof ServerError && error.code === "unreachable") fail(ref, "offline", server.name)
      else fail(ref, "error", server.name)
      console.warn(`Failed to download ${ref.id}@${ref.version} while opening the project:`, error instanceof Error ? error.message : error)
    }
  }
  send({ phase: "done", index: todo.length, total: todo.length })
  return { ...result, state: offline ? "offline" : "done" }
}

// ---------- 렌더러용 에셋 프로토콜 ----------

/** electron/main.cjs registerSchemesAsPrivileged 와 src/domain/server/serverAssetUrl.ts 와 같아야 한다 */
const ASSET_SCHEME = "simulator-asset"
const ASSET_HOST = "project"
const ASSET_SCOPE = /^[a-f0-9]{32}$/
const ASSET_FILES = new Set([MODEL_URL_FILE, ...Object.keys(THUMBNAIL_TYPE_BY_EXT).map((ext) => `thumbnail${ext}`)])

/**
 * simulator-asset://project/<scope>/<assetId>@<version>/model.glb
 * scope 는 편집기 창마다 main.cjs 가 만든 임의 토큰으로, 그 창에 열린 프로젝트 폴더만 가리킨다.
 * 모델은 model.bin 을 메인 프로세스 메모리에서 복호화해 내준다. 키를 받을 수 없거나 다른 프로젝트에서 복사한 파일이면 403.
 */
async function handleAssetRequest(request) {
  const respond = (status, text) => new Response(text, { status, headers: { "Access-Control-Allow-Origin": "*" } })
  try {
    const url = new URL(request.url)
    if (url.hostname !== ASSET_HOST) return respond(404, "Not found")
    const parts = url.pathname.split("/").filter(Boolean).map((part) => decodeURIComponent(part))
    if (parts.length !== 3 || !ASSET_SCOPE.test(parts[0]) || !ASSET_FILES.has(parts[2])) return respond(404, "Not found")
    const at = parts[1].lastIndexOf("@")
    if (at <= 0) return respond(404, "Not found")
    const id = parts[1].slice(0, at)
    const version = parts[1].slice(at + 1)
    if (!isSafeId(id) || !isSafeId(version)) return respond(404, "Not found")

    const project = projectAt(projectPathOfScope(parts[0]))
    if (!project) return respond(404, "Not found")
    const dir = projectAssetDir(project, id, version)
    if (!isPathInside(projectAssetsRoot(project), dir)) return respond(404, "Not found")
    const meta = tryReadMeta(dir)
    if (!meta || meta.source !== "server" || meta.id !== id || meta.version !== version) return respond(404, "Not found")

    let data
    let type
    if (parts[2] === MODEL_URL_FILE) {
      if (meta.projectId !== project.id || typeof meta.accountId !== "string" || !KEY_ID.test(String(meta.keyId))) {
        return respond(403, "Forbidden")
      }
      let key
      try {
        key = await assetKeyFor(meta.accountId, meta.keyId)
      } catch (error) {
        console.warn(`Asset key unavailable for ${id}@${version}:`, error instanceof Error ? error.message : error)
        return respond(403, "Forbidden")
      }
      try {
        data = decryptModel(await fsp.readFile(path.join(dir, MODEL_FILE)), key, assetAad(project.id, id, version, meta.keyId))
      } catch {
        console.warn(`Failed to decrypt ${id}@${version} for this project.`)
        return respond(403, "Forbidden")
      }
      type = "model/gltf-binary"
    } else {
      data = await fsp.readFile(path.join(dir, parts[2]))
      type = THUMBNAIL_TYPE_BY_EXT[path.extname(parts[2])] ?? "application/octet-stream"
    }
    return new Response(data, {
      status: 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(data.length),
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      },
    })
  } catch {
    return respond(404, "Not found")
  }
}

/**
 * app ready 이후 호출한다. 스킴 권한은 main.cjs 가 ready 전에 등록한다.
 * @param {Electron.Protocol} protocol
 * @param {{ projectPathForScope?: (scope: string) => string | null }} [options]
 */
function registerServerAssetProtocol(protocol, options = {}) {
  if (typeof options.projectPathForScope === "function") projectPathOfScope = options.projectPathForScope
  protocol.handle(ASSET_SCHEME, handleAssetRequest)
}

// ---------- 예전 공용 Library 정리 ----------

/**
 * 예전 버전은 Library/<company>/<id>@<version>/model.glb (평문) 와 Library/<company>/.thumbnails 를 썼다.
 * 이제 프로젝트별 암호화 저장만 쓰므로, 앱이 만든 폴더(meta.json 있음·.thumbnails·.download-*)만 지운다.
 */
async function cleanupLegacyLibrary() {
  const root = path.join(simulatorRoot(), LEGACY_LIBRARY_DIR)
  let companies
  try {
    companies = await fsp.readdir(root, { withFileTypes: true })
  } catch {
    return
  }
  for (const company of companies) {
    if (!company.isDirectory()) continue
    const companyDir = path.join(root, company.name)
    let entries
    try {
      entries = await fsp.readdir(companyDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const dir = path.join(companyDir, entry.name)
      const ours = entry.name === LEGACY_THUMBNAIL_CACHE_DIR
        || (entry.name.startsWith(".") && entry.name.includes(".download-"))
        || fs.existsSync(path.join(dir, META_FILE))
      if (ours) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {})
    }
    // 비어 있을 때만 지워진다
    await fsp.rmdir(companyDir).catch(() => {})
  }
  await fsp.rmdir(root).catch(() => {})
}

// ---------- IPC ----------

function wrap(fn) {
  return async (...args) => {
    try {
      return ok(await fn(...args))
    } catch (error) {
      if (!(error instanceof ServerError)) console.error("Server IPC failed:", error)
      return fail(error)
    }
  }
}

/**
 * @param {{
 *   ipcMain: Electron.IpcMain,
 *   isAppWindow: (event: Electron.IpcMainInvokeEvent) => boolean,
 *   projectPathOf?: (event: Electron.IpcMainInvokeEvent) => string | null,
 * }} options
 */
function registerServerIpc({ ipcMain, isAppWindow, projectPathOf }) {
  if (typeof projectPathOf === "function") projectPathOfEvent = projectPathOf
  const guard = (name, fn) => wrap(async (event, payload) => {
    if (!isAppWindow(event)) throw new Error(`Unauthorized ${name} request`)
    return fn(payload, event)
  })

  ipcMain.handle(CHANNELS.ping, guard("server-ping", () => ping()))
  ipcMain.handle(CHANNELS.login, guard("server-login", (payload) => login(payload)))
  ipcMain.handle(CHANNELS.logout, guard("server-logout", () => {
    clearSession()
    // 로그아웃하면 이 PC 에 남은 에셋 키도 지운다. 다시 로그인해야 받은 에셋을 열 수 있다
    clearAssetKeys()
    return null
  }))
  ipcMain.handle(CHANNELS.session, guard("server-session", () => currentSession()))
  ipcMain.handle(CHANNELS.assetsList, guard("server-assets-list", (_payload, event) => listAssets(projectPathOfEvent(event))))
  ipcMain.handle(CHANNELS.assetThumbnail, guard("server-asset-thumbnail", (payload, event) => assetThumbnail(payload, projectPathOfEvent(event))))
  ipcMain.handle(CHANNELS.assetDownload, guard("server-asset-download", (payload, event) => downloadAsset(payload, event.sender, projectPathOfEvent(event))))
  ipcMain.handle(CHANNELS.assetCacheStatus, guard("server-asset-cache-status", (_payload, event) => cacheStatus(projectPathOfEvent(event))))
  ipcMain.handle(CHANNELS.assetsPrepare, guard("server-assets-prepare", (payload, event) => prepareProjectAssets(payload, event.sender, projectPathOfEvent(event))))
  ipcMain.handle(CHANNELS.assetDelete, guard("server-asset-delete", (payload, event) => deleteDownloadedAsset(payload, projectPathOfEvent(event))))
}

/** app ready 이후 저장된 세션을 미리 확인한다 (safeStorage 는 ready 이후에만 쓸 수 있다) */
function warmServerSession() {
  void currentSession().catch((error) => {
    console.error("Failed to restore the server session:", error)
  })
  void cleanupLegacyLibrary().catch((error) => {
    console.error("Failed to clean up the legacy asset library:", error)
  })
}

module.exports = {
  registerServerIpc,
  registerServerAssetProtocol,
  warmServerSession,
  ASSET_SCHEME,
  toAppCompanyId,
  SERVER_CHANNELS: CHANNELS,
}
