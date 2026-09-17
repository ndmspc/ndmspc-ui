import { useState } from "react";
import { ViewportForm } from "./ViewportForm";
import { useConnectionStore } from "@/app_old/store/useConnectionStore";
import { FormEmptyState } from "./FormEmptyState";
import { useStore } from "@/app_old/store/useStore";
import { FormHeader } from "./FormHeader";
import { LoadFormsDialog } from "./LoadFormsDialog";
import type { FormProperties, WorkspaceFormConfig } from "@/app_old/types/forms";
import { fetchQuestionnaires } from "@/app_old/api/questionnaires";
import { useApiStore } from "@/app_old/store/useApiStore";

type ViewportFormWorkspace = Record<string, unknown> & {
  form?: WorkspaceFormConfig;
};

interface ViewportFormPanelProps {
  workspace: ViewportFormWorkspace;
  workspaceId: string;
  liveJson?: { form?: FormProperties };
  onApply?: (values: FormProperties) => void;
}

export function ViewportFormPanel({
  workspace,
  workspaceId,
  liveJson,
  onApply,
}: ViewportFormPanelProps) {
  const [isLoadFormsOpen, setIsLoadFormsOpen] = useState(false);

  const wsConnected = useConnectionStore((state) => state.wsConnected);
  const updateWorkspace = useStore((state) => state.updateWorkspace);

  const apiUrl = useApiStore((state) =>
    state.servers.find(
      (server) => server.id === state.activeServerId
    )?.url
  );

  const formsConfig: WorkspaceFormConfig | undefined = workspace?.form;
  const selectedFormId = formsConfig?.selectedFormId || "";
  const selectedForm = formsConfig?.availableForms?.find(
    (form) => form.q_type === selectedFormId
  );
  const formSchema = selectedForm || null;

  const handleSelectedFormChange = (id: string) => {
    if (!formsConfig) return;

    updateWorkspace(workspaceId, {
      ...workspace,
      form: {
        ...formsConfig,
        selectedFormId: id,
      },
    });
  };

  const handleLoadForms = async (location: string) => {
    if (!wsConnected) {
      throw new Error("Server not connected.");
    }

    if (!apiUrl) {
      throw new Error("No server configured.");
    }

    const response = await fetchQuestionnaires(apiUrl, location);
    const firstForm = response.forms[0];

    if (!firstForm) {
      throw new Error("No questionnaires found.");
    }

    updateWorkspace(workspaceId, {
      ...workspace,
      form: {
        location,
        availableForms: response.forms,
        selectedFormId: firstForm.q_type,
      },
    });
  };

  const handleRemoveQuestionnaire = () => {
    if (!window.confirm("Remove questionnaire from workspace?")) return;

    updateWorkspace(workspaceId, {
      ...workspace,
      form: undefined,
    });
  };

  return (
    <div className="w-full h-full border border-border rounded-lg md:rounded-xl bg-card overflow-auto shadow-inner transition-colors">
      {formSchema ? (
        <div className="w-full p-3 md:p-6">
          <FormHeader
            selectedFormId={selectedFormId}
            forms={formsConfig?.availableForms || []}
            source={formsConfig?.location}
            onSelectedFormChange={handleSelectedFormChange}
            onChangeSourceClick={() => setIsLoadFormsOpen(true)}
            onRemoveQuestionnaire={handleRemoveQuestionnaire}
          />
          <ViewportForm
            key={selectedFormId}
            schema={formSchema}
            initialValues={liveJson?.form}
            isConnected={wsConnected}
            onApply={onApply}
          />
        </div>
      ) : (
        <FormEmptyState
          isConnected={wsConnected}
          onLoadFormsClick={() => setIsLoadFormsOpen(true)}
        />
      )}

      <LoadFormsDialog
        open={isLoadFormsOpen}
        initialLocation={formsConfig?.location}
        onOpenChange={setIsLoadFormsOpen}
        onLoad={handleLoadForms}
      />
    </div>
  );
}
