import { useEffect } from "react";
import { PerspectiveCamera, Plane, RenderTarget, SRGBColorSpace, Vector3, WebGLRenderTarget, type WebGLRenderer } from "three";
import { useThree } from "@react-three/fiber";
import { PROJECT_THUMBNAIL, PROJECT_TURNTABLE } from "@/constants/projectThumbnail";
import { FACTORY_ROOM } from "@/constants/factoryRoom";
import { useSceneStore } from "@/stores/useSceneStore";
import { registerTurntableCapture } from "@/viewport/capture/turntableCapture";
import { UNDERLAY_AXES_RENDER_ORDER, UNDERLAY_GRID_RENDER_ORDER } from "@/viewport/environment/gridUnderlay";
import { isWebGPURenderer } from "@/viewport/renderer/createRenderer";

/** 지붕 트러스 아래에서 장면을 잘라, 위에서 내려다볼 때 지붕이 설비를 가리지 않게 한다. */
const ROOF_CUT_HEIGHT = FACTORY_ROOM.defaultWallHeight - FACTORY_ROOM.girderDepth - 0.2;

const { frames, width, height, elevation, startAzimuth, fov, margin, distanceScale, quality, maxBytes } = PROJECT_TURNTABLE;

/**
 * 프로젝트를 저장할 때 사용자 카메라는 건드리지 않고, 별도 카메라로 장면 전체가 보이게 잡아
 * 오프스크린 렌더 타깃에 둘레를 돌며 그린다. 화면에는 아무것도 그리지 않는다.
 * 후처리(톤매핑 등)는 거치지 않아 실제 화면과 색감이 조금 다를 수 있다. WebGL·WebGPU 렌더러를 모두 지원한다.
 */
export default function TurntableBridge() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const get = useThree((state) => state.get);
  const setFrameloop = useThree((state) => state.setFrameloop);

  useEffect(() => {
    const gpu = isWebGPURenderer(gl);
    // WebGPU 렌더러는 WebGLRenderer 와 같은 render/setRenderTarget 을 쓰고, 픽셀은 비동기로 읽는다.
    const renderer = gl as WebGLRenderer & { renderAsync(scene: unknown, camera: unknown): Promise<void>; readRenderTargetPixelsAsync(target: unknown, x: number, y: number, w: number, h: number): Promise<ArrayLike<number>> };

    registerTurntableCapture(async () => {
      const { objects } = useSceneStore.getState();
      if (objects.length === 0) return null;

      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const object of objects) {
        minX = Math.min(minX, object.x);
        maxX = Math.max(maxX, object.x);
        minZ = Math.min(minZ, object.z);
        maxZ = Math.max(maxZ, object.z);
      }
      const center = new Vector3((minX + maxX) / 2, 0.8, (minZ + maxZ) / 2);
      const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2 + margin;
      const distance = (radius / Math.sin((fov * Math.PI) / 360)) * distanceScale;

      const sheet = document.createElement("canvas");
      sheet.width = width * frames;
      sheet.height = height;
      const context = sheet.getContext("2d");
      if (!context) return null;
      context.fillStyle = PROJECT_THUMBNAIL.background;
      context.fillRect(0, 0, sheet.width, sheet.height);

      const camera = new PerspectiveCamera(fov, width / height, 0.1, distance + radius * 4 + 200);
      const target = gpu ? new RenderTarget(width, height, { samples: 4 }) : new WebGLRenderTarget(width, height, { samples: 4 });
      target.texture.colorSpace = SRGBColorSpace;
      const previousTarget = renderer.getRenderTarget();
      const previousClipping = renderer.clippingPlanes;
      const frame = document.createElement("canvas");
      frame.width = width;
      frame.height = height;
      const frameContext = frame.getContext("2d");
      if (!frameContext) return null;
      // 편집용 바닥 격자와 월드 축선은 썸네일에서 뺀다.
      const hidden: { visible: boolean }[] = [];
      scene.traverse((object) => {
        if (object.visible && (object.renderOrder === UNDERLAY_GRID_RENDER_ORDER || object.renderOrder === UNDERLAY_AXES_RENDER_ORDER)) {
          object.visible = false;
          hidden.push(object);
        }
      });
      renderer.clippingPlanes = [new Plane(new Vector3(0, -1, 0), ROOF_CUT_HEIGHT)];
      const pixels = new Uint8Array(width * height * 4);
      // 캡처 중 화면용 렌더 루프가 끼어들어 지붕 절단·격자 숨김 상태가 비치지 않게 잠시 멈춘다.
      const previousFrameloop = get().frameloop;
      setFrameloop("never");

      try {
        const elevationRad = (elevation * Math.PI) / 180;
        for (let index = 0; index < frames; index += 1) {
          const azimuth = ((startAzimuth + (360 / frames) * index) * Math.PI) / 180;
          camera.position.set(
            center.x + Math.sin(azimuth) * Math.cos(elevationRad) * distance,
            center.y + Math.sin(elevationRad) * distance,
            center.z + Math.cos(azimuth) * Math.cos(elevationRad) * distance,
          );
          camera.lookAt(center);
          camera.updateMatrixWorld();

          renderer.setRenderTarget(target as WebGLRenderTarget);
          let source: ArrayLike<number> = pixels;
          let flip = true;
          if (gpu) {
            await renderer.renderAsync(scene, camera);
            source = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
            flip = false;
          } else {
            renderer.render(scene, camera);
            renderer.readRenderTargetPixels(target as WebGLRenderTarget, 0, 0, width, height, pixels);
          }

          // WebGL 렌더 타깃은 아래 행부터 저장되어 있어 위아래를 뒤집는다. WebGPU 는 위 행부터다.
          const image = context.createImageData(width, height);
          const stride = width * 4;
          for (let row = 0; row < height; row += 1) {
            const from = flip ? height - 1 - row : row;
            for (let i = 0; i < stride; i += 1) image.data[row * stride + i] = source[from * stride + i];
          }
          // 투명한 픽셀(배경 없음)이 미니맵을 비치지 않게, 불투명 배경 위에 합성한다.
          frameContext.putImageData(image, 0, 0);
          context.drawImage(frame, index * width, 0);
        }
      } catch {
        return null;
      } finally {
        renderer.setRenderTarget(previousTarget);
        renderer.clippingPlanes = previousClipping;
        setFrameloop(previousFrameloop);
        for (const object of hidden) object.visible = true;
        target.dispose();
      }

      const mime = PROJECT_THUMBNAIL.mime;
      const blob = await new Promise<Blob | null>((resolve) => sheet.toBlob(resolve, mime, quality));
      if (!blob || blob.type !== mime || blob.size > maxBytes) return null;
      return new Uint8Array(await blob.arrayBuffer());
    });
    return () => registerTurntableCapture(null);
  }, [gl, scene, get, setFrameloop]);

  return null;
}
