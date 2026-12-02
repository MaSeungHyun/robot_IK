import { PROJECT_THUMBNAIL } from "@/constants/projectThumbnail";
import { useSceneStore } from "@/stores/useSceneStore";
import { computeView, drawLayout, minimapColors } from "@/viewport/minimap/minimapDraw";

const { width, height, background, mime, quality, padding, maxBytes } = PROJECT_THUMBNAIL;

/**
 * 현재 장면의 배치도를 WebP 썸네일로 만든다. 화면 미니맵(표시 설정, 카메라 표시, 재생 중 AMR 위치)과
 * 무관하게 저장된 장면 데이터만으로 그리므로 저장할 때마다 같은 결과가 나온다.
 * 설비가 없거나 WebP 인코딩이 안 되거나 용량이 크면 null (기본 미리보기를 쓴다).
 */
export async function renderMinimapThumbnail(): Promise<Uint8Array | null> {
  const { objects, settings } = useSceneStore.getState();
  if (objects.length === 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  drawLayout(context, objects, computeView(objects, width, height, padding, settings), {
    colors: minimapColors(),
    doorWidthOf: (id) => settings[id]?.doorWidth ?? 4,
    settings,
  });

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
  // 지원하지 않는 형식이면 브라우저가 PNG 로 대신 인코딩한다. 확장자와 다른 데이터는 저장하지 않는다.
  if (!blob || blob.type !== mime || blob.size > maxBytes) return null;
  return new Uint8Array(await blob.arrayBuffer());
}
