import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { amrUrl, demoCarFrameUrl, demoDoorUrls, demoRobotArmUrl, palletUrl } from "@/constants/modelAssets";
import { CRANE, CYCLE, RACKS } from "@/demo/choreography";
import { createDemoWorld } from "@/demo/demoWorld";
import { useGLTF } from "@/lib/three/gltfLoader";
import { StackerCrane } from "@/models/StackerCrane";
import { RackAsrs } from "@/models/Rack";
import { useSceneStore } from "@/stores/useSceneStore";
import { useSimulationStore } from "@/stores/useSimulationStore";

/** 데모 템플릿의 연출 id (SceneTemplate.demo). */
export const CAR_DOOR_DEMO = "car-door-asrs";

type Urls = { carFrame: string; robot: string; doors: Record<"FL" | "FR" | "RL" | "RR", string> };

function DemoShow({ urls }: { urls: Urls }) {
  const amr = useGLTF(amrUrl).scene, pallet = useGLTF(palletUrl).scene;
  const carFrame = useGLTF(urls.carFrame).scene, robot = useGLTF(urls.robot).scene;
  const fl = useGLTF(urls.doors.FL).scene, fr = useGLTF(urls.doors.FR).scene, rl = useGLTF(urls.doors.RL).scene, rr = useGLTF(urls.doors.RR).scene;
  const world = useMemo(() => createDemoWorld({ amr, pallet, robot, carFrame, doors: { FL: fl, FR: fr, RL: rl, RR: rr } }), [amr, pallet, robot, carFrame, fl, fr, rl, rr]);
  useEffect(() => { for (const problem of world.problems) console.warn("[데모] " + problem); return () => world.dispose(); }, [world]);

  const clock = useRef(0);
  const craneView = useMemo(() => () => world.crane.axes, [world]);
  useFrame((_, delta) => {
    const { running, speed } = useSimulationStore.getState();
    if (useSceneStore.getState().editing) clock.current = 0;
    else if (running) clock.current += Math.min(delta, 0.1) * speed;
    world.update(clock.current % CYCLE, Math.floor(clock.current / CYCLE));
  });

  return (
    <>
      <primitive object={world.root} dispose={null} />
      <group position={[CRANE.x, 0, CRANE.z]}><StackerCrane id="demo-crane" view={craneView} /></group>
      {RACKS.map((rack, i) => (
        <group key={i} position={[rack.x, 0, rack.z]} rotation={[0, rack.yaw, 0]}><RackAsrs id={`demo-rack-${i}`} /></group>
      ))}
    </>
  );
}

/** 자동차 도어 조립 + AS/RS 연출 (템플릿 `demo: "car-door-asrs"` 일 때만 장면에 붙는다). Play 동안 재생된다. */
export default function CarDoorDemo() {
  const { FL, FR, RL, RR } = demoDoorUrls;
  if (!demoCarFrameUrl || !demoRobotArmUrl || !FL || !FR || !RL || !RR) return null;
  return <Suspense fallback={null}><DemoShow urls={{ carFrame: demoCarFrameUrl, robot: demoRobotArmUrl, doors: { FL, FR, RL, RR } }} /></Suspense>;
}
