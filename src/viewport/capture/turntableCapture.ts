let capture: (() => Promise<Uint8Array | null>) | null = null;

/** TurntableBridge 가 R3F 렌더러로 턴테이블을 찍는 함수를 등록한다. */
export function registerTurntableCapture(fn: (() => Promise<Uint8Array | null>) | null) {
  capture = fn;
}

/** 장면 둘레 8방향 이미지를 가로로 이은 WebP 한 장. 만들지 못하면 null (저장은 계속한다). */
export function captureTurntable(): Promise<Uint8Array | null> {
  return capture ? capture() : Promise.resolve(null);
}
