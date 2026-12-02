/** 사용자가 불러온 HDR 파일(.hdr/.exr)을 IndexedDB 에 한 개만 보관한다. 설정(localStorage)에는 파일 이름만 남는다. */
const DB_NAME = "factory-simulator-hdr";
const STORE = "files";
const KEY = "custom";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export type StoredHdr = { name: string; blob: Blob };

export function saveCustomHdr(file: File): Promise<IDBValidKey> {
  return run("readwrite", (store) => store.put({ name: file.name, blob: file } satisfies StoredHdr, KEY));
}

export async function loadCustomHdr(): Promise<StoredHdr | null> {
  return ((await run("readonly", (store) => store.get(KEY))) as StoredHdr | undefined) ?? null;
}
