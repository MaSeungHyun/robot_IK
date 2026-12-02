import { Box3, Matrix4, type Mesh, type Object3D } from "three";

const bounds = new Map<string, [number, number]>();

export function serverAssetBoundsKey(ref: { id: string; version: string } | null | undefined): string | null {
  return ref ? `${ref.id}@${ref.version}` : null;
}

export function setServerAssetBounds(key: string, size: [number, number]) {
  const prev = bounds.get(key);
  if (prev && Math.abs(prev[0] - size[0]) < 1e-4 && Math.abs(prev[1] - size[1]) < 1e-4) return;
  bounds.set(key, size);
}

export function getServerAssetBounds(key: string | null | undefined): [number, number] | undefined {
  return key ? bounds.get(key) : undefined;
}

/** Origin-centred XZ size of a model in its local frame (ignores the root's world pose). */
export function measureLocalXz(root: Object3D): [number, number] {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const box = new Box3();
  const tmp = new Box3();
  const matrix = new Matrix4();
  let any = false;
  root.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox;
    if (!local) return;
    tmp.copy(local).applyMatrix4(matrix.copy(mesh.matrixWorld).premultiply(inverse));
    if (any) box.union(tmp);
    else { box.copy(tmp); any = true; }
  });
  if (!any || box.isEmpty()) return [0, 0];
  return [
    2 * Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
    2 * Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
  ];
}
