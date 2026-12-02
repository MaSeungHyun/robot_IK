/** Translucent unit box used while a placement-ghost GLB is loading, or if that load fails. */
export default function GhostFallback() {
  return (
    <mesh position={[0, 0.5, 0]} raycast={() => { }}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial
        color="#02dfef"
        transparent
        opacity={0.3}
        depthWrite={false}
        toneMapped={false}
        fog={false}
      />
    </mesh>
  );
}