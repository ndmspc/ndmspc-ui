import { SidebarForm } from "../forms/SidebarForm";
import { ScrollArea } from "../ui/scroll-area";
import { Button } from "../ui/button";
import { Pencil, Upload, RotateCcw, Trash2 } from "lucide-react";

export function Inspector({ activeWorkspace, onFormChange, onExport, initialValues, onFileUpload, onApiFetch, onRenameWorkspace, onDeleteWorkspace, onDeleteProperty, onRun, onResetHistory, wsConnected, onConnectWs }: any) {
  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="p-3 md:p-4 border-b border-border bg-muted/20">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-primary truncate">
            {activeWorkspace.title}
          </h1>
          {activeWorkspace.id !== "loader" && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onRenameWorkspace}
                className="h-6 w-6 text-muted-foreground hover:text-primary"
                aria-label="Rename workspace"
              >
                <Pencil className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onDeleteWorkspace}
                className="h-6 w-6 text-muted-foreground hover:text-destructive"
                aria-label="Delete workspace"
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          )}
        </div>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-3 md:p-4 min-w-[240px] md:min-w-[280px]">
          {activeWorkspace.id === 'loader' ? (
            <div className="space-y-6">
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-border rounded-xl cursor-pointer hover:bg-muted/50 transition-all group">
                <Upload className="h-6 w-6 mb-2 opacity-20 group-hover:text-primary transition-all" />
                <span className="text-[9px] uppercase font-black">Drop JSON Schema</span>
                <input type="file" className="hidden" accept=".json" onChange={onFileUpload} />
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onApiFetch}
                className="w-full h-8 rounded-full text-[9px] uppercase font-bold border-dashed border-primary/20 hover:bg-primary/5"
              >
                Fetch /api State
              </Button>
              {onResetHistory && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onResetHistory}
                  className="w-full h-8 rounded-full text-[9px] uppercase font-bold border-dashed border-destructive/20 hover:bg-destructive/5 text-destructive hover:text-destructive"
                >
                  <RotateCcw size={10} className="mr-2" />
                  Reset API History
                </Button>
              )}
            </div>
          ) : (
            <SidebarForm
              key={activeWorkspace.id}
              schema={activeWorkspace}
              initialValues={initialValues}
              onChange={onFormChange}
              onExport={onExport}
              onRun={onRun}
              wsConnected={wsConnected}
              onConnectWs={onConnectWs}
              workspaceId={activeWorkspace.id}
              onDeleteProperty={onDeleteProperty}
            />
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

