import { useSceneStore } from "@/stores/useSceneStore";
import Rack from "@/models/Rack/Rack";
import RackAsrs from "@/models/Rack/RackAsrs";
import RackMobile from "@/models/Rack/RackMobile";

/** Scene kind "rack" in the editor: Rack_m (rackType "mobile") and the AS/RS rack (rackType "asrs") are their own models, distinct from Rack.glb. */
export default function RackModel({ id }: { id: string }) {
  const type = useSceneStore((state) => state.settings[id]?.rackType);
  if (type === "asrs") return <RackAsrs id={id} />;
  return type === "mobile" ? <RackMobile /> : <Rack />;
}
