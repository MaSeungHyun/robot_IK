import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useMemo, useRef } from "react";
import { Selection } from "@react-three/postprocessing";
import type { AmbientLight } from "three";
import SceneBoundary from "@/viewport/SceneBoundary";
import { useShallow } from "zustand/react/shallow";
import { useSimulationStore } from "@/stores/useSimulationStore";
import SimulatorScene from "@/viewport/SimulatorScene";
import { useSceneStore } from "@/stores/useSceneStore";
import { useAgvPathStore } from "@/stores/useAgvPathStore";
import ModelWarmup from "@/viewport/ModelWarmup";
import ProgramPin from "@/viewport/ProgramPin";
import ModelLoader from "@/viewport/models/ModelLoader";
import ThumbnailBaker from "@/viewport/thumbnails/ThumbnailBaker";
import TurntableBridge from "@/viewport/capture/TurntableBridge";
import ViewportCamera from "@/viewport/camera/ViewportCamera";
import EditorOverlays from "@/viewport/editor/EditorOverlays";
import PostProcessing from "./PostProcessing";
import WebGPUFrame from "@/viewport/renderer/WebGPUFrame";
import { createRenderer, isWebGPURenderer } from "@/viewport/renderer/createRenderer";
import { applyRendererEnvironment } from "@/viewport/environment/applySceneEnvironment";
import { configureKTX2 } from "@/lib/three/gltfLoader";
import { RENDER_QUALITY } from "@/constants/viewport";
import {
  selectRenderQuality,
  useViewportSettingsStore,
} from "@/stores/useViewportSettingsStore";
import PerfReadout, { PerfCollector } from "./PerfOverlay";
import Minimap from "@/viewport/minimap/Minimap";
import MinimapProbe from "@/viewport/minimap/MinimapProbe";
import { Environment } from "@/viewport/environment";

const CAMERA = { position: [5, 4.5, 6] as [number, number, number], fov: 45 };

export default function Viewport() {
  const renderQuality = useViewportSettingsStore(selectRenderQuality);
  // Requested renderer; a failed WebGPU init remounts as WebGL until the option is toggled again.
  const wantWebGPU = useViewportSettingsStore((s) => s.webgpu && !s.webgpuFailed);
  const antialias = useViewportSettingsStore((s) => s.antialias);
  const webgpu = useViewportSettingsStore((s) => s.activeRenderer === "webgpu");
  const ambientLight = useRef<AmbientLight>(null);
  const bloomLights = useMemo(() => [ambientLight], []);
  const { transferMode, run, running, setStats, setProgress } =
    useSimulationStore(
      useShallow((s) => ({
        transferMode: s.transferMode,
        run: s.run,
        running: s.running,
        setStats: s.setStats,
        setProgress: s.setProgress,
      })),
    );

  const onProgress = useCallback(
    (count: number, status: string) => setProgress({ count, status }),
    [setProgress],
  );

  return (
    <div className="relative h-full w-full bg-[#101820]">
      <SceneBoundary resetKey={run}>
        <Canvas
          // Switching renderer needs a fresh canvas and root; R3F disposes the old renderer on unmount.
          key={wantWebGPU ? `webgpu-${antialias ? "aa" : "off"}` : "webgl"}
          camera={CAMERA}
          // WebGL: no canvas MSAA (the EffectComposer multisamples), stencil for the outline. See createRenderer.
          gl={(props) => createRenderer(props, wantWebGPU, antialias)}
          shadows="percentage"
          dpr={[1, RENDER_QUALITY[renderQuality].maxDpr]}
          onCreated={({ gl }) => {
            // Apply output colour space / exposure before the first compile and warmup.
            applyRendererEnvironment(gl);
            // KTX2 textures (optimized GLBs): pick transcode targets for this renderer.
            configureKTX2(gl);
            // Synchronous shader error checks block on every compile; keep them for development.
            if (import.meta.env.PROD && !isWebGPURenderer(gl)) gl.debug.checkShaderErrors = false;
          }}
          onPointerMissed={(event) => {
            if (
              event.button === 0 &&
              event.detail <= 1 &&
              !useSceneStore.getState().pending &&
              !useAgvPathStore.getState().drawingFor
            )
              useSceneStore.getState().select(null);
          }}
        >
          
          <Environment ambientRef={ambientLight} />
          <EditorOverlays />
          <ViewportCamera />
          {import.meta.env.DEV && <PerfCollector />}
          <MinimapProbe />
          <TurntableBridge />
          <Selection>
            <ModelLoader />
            <ModelWarmup />
            <ProgramPin />
            <ThumbnailBaker />
            <Suspense fallback={null}>
              <SimulatorScene
                simulationRun={run}
                running={running}
                transferMode={transferMode}
                onStats={setStats}
                onProgress={onProgress}
              />
            </Suspense>
            {webgpu ? <WebGPUFrame /> : <PostProcessing lights={bloomLights} toneMapping="agx" />}
          </Selection>
        </Canvas>
      </SceneBoundary>
      {import.meta.env.DEV && <PerfReadout />}
      <Minimap />
    </div>
  );
}
