import { useSceneStore } from "@/stores/useSceneStore";
import { isForkliftRole } from "@/types/layout";
import AMR from "@/models/Vehicle/AMR";
import AgvBody from "@/models/Vehicle/AgvBody";
import ForkliftModel from "@/models/Vehicle/ForkliftModel";
import RollerTop from "@/models/Vehicle/RollerTop";

/** Scene kind "amr" in the editor, by amrRole: forklift roles show the forklift model, "agv" the lifting AGV, "ship" an AMR with a roller top. */
export default function VehicleModel({ id }: { id: string }) {
  const role = useSceneStore((state) => state.settings[id]?.amrRole);
  if (isForkliftRole(role)) return <ForkliftModel />;
  if (role === "agv") return <AgvBody />;
  return role === "ship" ? <><AMR /><RollerTop /></> : <AMR />;
}
