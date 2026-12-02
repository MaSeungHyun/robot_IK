import { create } from "zustand";

/** 프로젝트를 열었는데 쓸 수 없는 서버 에셋 하나와 장면에서 쓰는 개수 */
export type LostAsset = { id: string; version: string; name: string; count: number };

interface LostAssetsState {
  /** 프로젝트를 열 때 한 번만 채운다. 비어 있으면 대화상자를 띄우지 않는다 */
  lost: LostAsset[];
  offer: (lost: LostAsset[]) => void;
  dismiss: () => void;
}

/** 에셋 준비(스플래시) 뒤에도 쓸 수 없는 에셋 목록. 사용자가 '장면에서 제외'/'남겨두기'를 고르면 비운다 */
export const useLostAssetsStore = create<LostAssetsState>((set) => ({
  lost: [],
  offer: (lost) => set({ lost }),
  dismiss: () => set({ lost: [] }),
}));
