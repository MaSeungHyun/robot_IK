// Vehicle family (AMR, forklift, AGV): bodies, the shared carrier shell and route line, and the amrRole → body switch.
export { default as AMR } from "@/models/Vehicle/AMR";
export { default as AgvBody } from "@/models/Vehicle/AgvBody";
export { default as Forklift } from "@/models/Vehicle/Forklift";
export { default as ForkliftModel } from "@/models/Vehicle/ForkliftModel";
export { default as RollerTop } from "@/models/Vehicle/RollerTop";
export { default as VehicleCarrier } from "@/models/Vehicle/VehicleCarrier";
export { default as VehicleModel } from "@/models/Vehicle/VehicleModel";
export { default as VehiclePath, type VehicleRoute } from "@/models/Vehicle/VehiclePath";
