import { rackUrl } from "@/constants/modelAssets";
import { useInstanceModel } from "@/viewport/instancing/useInstanceModel";
import { useClonedGlb } from "@/models/shared/useClonedGlb";

export default function Rack() {
  const model = useClonedGlb(rackUrl);
  useInstanceModel(model, true);
  return <primitive object={model} dispose={null} />;
}
