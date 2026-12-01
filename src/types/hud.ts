import type { INSPECTOR_TABS, OBJECT_PROPERTIES_TABS, WORKSPACE_MODES } from "@/constants/hud";

export type WorkspaceMode = (typeof WORKSPACE_MODES)[number]["id"];
export type InspectorTab = (typeof INSPECTOR_TABS)[number]["id"];
export type ObjectPropertiesTab = (typeof OBJECT_PROPERTIES_TABS)[number]["id"];

