import { useMemo } from "react";
import { filterCatalogTemplates } from "@/constants/companyCatalogs";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { blankSceneTemplate, useProjectStore } from "@/stores/useProjectStore";
import type { SceneTemplate } from "@/types/sceneTemplate";
import CreateProjectDialog from "@/ui/project/CreateProjectDialog";
import ProjectUnsavedDialog from "@/ui/project/ProjectUnsavedDialog";

/** 타이틀바 메뉴와 프로젝트 매니저가 공유하는 새 프로젝트 대화상자. */
export default function ProjectCreateHost() {
  const catalog = useCompanyStore((state) => state.catalog);
  const creating = useProjectStore((state) => state.creating);
  const busy = useProjectStore((state) => state.busy);
  const projects = useProjectStore((state) => state.projects);
  const error = useProjectStore((state) => state.error);
  const clearError = useProjectStore((state) => state.clearError);
  const projectsDir = useProjectStore((state) => state.projectsDir);
  const createProject = useProjectStore((state) => state.createProject);
  const closeCreateDialog = useProjectStore((state) => state.closeCreateDialog);
  const chooseLocation = useProjectStore((state) => state.chooseLocation);

  const templates = useMemo<SceneTemplate[]>(() => {
    const list = catalog ? filterCatalogTemplates(catalog) : [];
    return [blankSceneTemplate(), ...list];
  }, [catalog]);

  const takenNames = useMemo(() => new Set(projects.map((project) => project.name.trim().toLowerCase())), [projects]);

  return (
    <>
      <CreateProjectDialog
        open={creating}
        templates={templates}
        defaultLocation={projectsDir || ""}
        busy={busy}
        takenNames={takenNames}
        error={creating ? error : null}
        onClearError={clearError}
        onClose={closeCreateDialog}
        onBrowse={chooseLocation}
        onCreate={async (name, template, directory) => {
          const ok = await createProject(name, template, directory);
          if (ok) closeCreateDialog();
          return ok;
        }}
      />
      <ProjectUnsavedDialog />
    </>
  );
}
