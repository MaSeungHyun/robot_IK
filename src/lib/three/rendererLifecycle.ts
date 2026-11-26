import type { RootState } from "@react-three/fiber";

/** 렌더러를 해제하기 전에 진행 중인 GPU 작업(compileAsync 등)을 기다려 주는 최대 시간 (ms). 이 시간이 지나면 그냥 해제한다 */
const DISPOSE_WAIT_MS = 8000;

type Disposable = { dispose?: () => unknown };

/** 렌더러별로 아직 끝나지 않은 GPU 작업 */
const pending = new WeakMap<object, Set<Promise<unknown>>>();
/** dispose 가드를 이미 심은 렌더러 */
const guarded = new WeakSet<object>();
/** 해제가 시작된 렌더러. 이 렌더러로는 더 이상 GPU 작업을 시작하지 않는다 */
const disposing = new WeakSet<object>();

/**
 * R3F Canvas 를 다시 만들면(렌더러 WebGL <-> WebGPU 전환) 이전 렌더러가 dispose 된다. WebGPU 는 dispose 가
 * 모든 GPU 버퍼를 즉시 destroy 하므로, 그 순간 진행 중인 compileAsync 가 있으면
 * "Buffer used in submit while destroyed" 검증 오류가 난다. 해제를 진행 중인 작업이 끝날 때까지 미룬다.
 */
function guardDispose(gl: Disposable) {
  if (guarded.has(gl) || typeof gl.dispose !== "function") return;
  guarded.add(gl);
  const original = gl.dispose.bind(gl);
  gl.dispose = () => {
    disposing.add(gl);
    const jobs = pending.get(gl);
    if (!jobs || jobs.size === 0) return original();
    const settled = Promise.allSettled([...jobs]);
    const timeout = new Promise((resolve) => setTimeout(resolve, DISPOSE_WAIT_MS));
    return Promise.race([settled, timeout]).then(() => original());
  };
}

/** 이 렌더러로 시작한 GPU 작업을 등록한다. 렌더러 해제는 이 작업이 끝난 뒤로 미뤄진다 */
export function trackGpuJob<T>(gl: object, job: Promise<T>): Promise<T> {
  guardDispose(gl as Disposable);
  let jobs = pending.get(gl);
  if (!jobs) pending.set(gl, (jobs = new Set()));
  const set = jobs;
  set.add(job);
  const done = () => { set.delete(job); };
  job.then(done, done);
  return job;
}

/** 렌더러가 아직 현재 Canvas 의 것이고 해제 중이 아닌지. 워밍업 같은 긴 작업이 단계마다 확인한다 */
export function isRendererLive(get: () => RootState, gl: object): boolean {
  if (disposing.has(gl)) return false;
  const state = get();
  return state.gl === (gl as RootState["gl"]) && state.internal.active !== false;
}
