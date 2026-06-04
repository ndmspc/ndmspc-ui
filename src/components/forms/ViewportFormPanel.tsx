import { useMemo } from "react";
import { ViewportForm } from "./ViewportForm";

interface ViewportFormPanelProps {
  workspace: any;
  workspaceId: string;
  liveJson: any;
  onFormChange?: (values: any) => void;
}

export function ViewportFormPanel({
  workspace,
  workspaceId,
  liveJson,
  onFormChange,
}: ViewportFormPanelProps) {
  const formDefinition = workspace?.form?.properties ? workspace.form : null;

  const formSchema = useMemo(() => {
    if (!formDefinition?.properties) return null;

    return {
      id: `${workspaceId}-form`,
      title: `${workspace?.title || "Workspace"} Form`,
      type: "object",
      inspector: {
        properties: formDefinition.properties,
      },
    };
  }, [formDefinition, workspace?.title, workspaceId]);

  const handleFormChange = (values: any) => {
    onFormChange?.({
      ...(liveJson || {}),
      form: values,
    });
  };

  return (
    <div className="w-full h-full border border-border rounded-lg md:rounded-xl bg-card overflow-auto shadow-inner transition-colors">
      {formSchema ? (
        <div className="p-3 md:p-6 max-w-4xl">
          <ViewportForm
            key={formSchema.id}
            schema={formSchema}
            initialValues={liveJson?.form}
            onChange={handleFormChange}
          />
        </div>
      ) : (
        <div className="h-full flex items-center justify-center p-6">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            No form in current workspace
          </p>
        </div>
      )}
    </div>
  );
}
