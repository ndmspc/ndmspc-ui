
import { useState } from "react";
import { useStore } from "../../store/useStore";
import { ScrollArea } from "../ui/scroll-area";
import { Database, Braces, FileCode, DownloadCloud } from "lucide-react";
import { Button } from "../ui/button";

export function StateManager({ onExport }: { onExport: (id: string) => void }) {
  const { workspaces, liveConfigs } = useStore();
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(workspaces[0]?.id);

  const selectedWorkspace = workspaces.find(ws => ws.id === selectedWorkspaceId);

  return (
    <div className="flex flex-col h-full bg-card font-mono border border-border rounded-xl overflow-hidden shadow-2xl backdrop-blur-md">
      <div className="p-3 sm:p-4 border-b bg-muted/50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-primary" />
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-primary">Global_Registry_Explorer</span>
        </div>
      </div>
      
      <div className="flex flex-1 overflow-hidden">
        {/* Left side - Workspace list */}
        <div className="w-48 sm:w-56 md:w-64 border-r border-border shrink-0 flex flex-col">
          <div className="p-2 border-b bg-muted/30 shrink-0">
            <span className="text-[9px] uppercase font-bold opacity-60">Workspaces</span>
          </div>
          <ScrollArea className="flex-1">
            <div className="p-2 space-y-1">
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  onClick={() => setSelectedWorkspaceId(ws.id)}
                  className={`w-full text-left px-3 py-2 rounded text-[10px] sm:text-xs font-semibold transition-colors ${
                    selectedWorkspaceId === ws.id
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-muted/50'
                  }`}
                >
                  {ws.title}
                </button>
              ))}
            </div>
          </ScrollArea>
        </div>

        {/* Right side - Selected workspace details */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {selectedWorkspace ? (
            <>
              <div className="p-3 sm:p-4 border-b bg-muted/30 flex items-center justify-between shrink-0">
                <span className="text-xs sm:text-sm font-black uppercase italic">{selectedWorkspace.title}</span>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="h-6 text-[8px] sm:text-[9px] uppercase gap-1 sm:gap-2" 
                  onClick={() => onExport(selectedWorkspace.id)}
                >
                  <DownloadCloud size={12} /> <span className="hidden sm:inline">Export Schema</span><span className="sm:hidden">Export</span>
                </Button>
              </div>
              <div className="flex-1 flex flex-col p-3 sm:p-4 md:p-6 gap-4 overflow-hidden">
                <div className="flex-1 flex flex-col border border-border/50 rounded-lg bg-muted/10 overflow-hidden min-h-0">
                  <div className="p-2 border-b bg-muted/30 flex items-center gap-2 shrink-0">
                    <FileCode size={12} />
                    <span className="text-[9px] uppercase font-bold opacity-60">Schema_Definition</span>
                  </div>
                  <div className="flex-1 overflow-auto">
                    <pre className="p-3 sm:p-4 text-[9px] sm:text-[10px] text-primary/60">
                      {JSON.stringify({
                        title: selectedWorkspace.title,
                        inspector: selectedWorkspace.inspector,
                        form: selectedWorkspace.form,
                        metadata: selectedWorkspace.metadata 
                      }, null, 2)}
                    </pre>
                  </div>
                </div>
                <div className="flex-1 flex flex-col border border-primary/20 rounded-lg bg-primary/[0.02] overflow-hidden min-h-0">
                  <div className="p-2 border-b bg-primary/5 flex items-center gap-2 text-primary shrink-0">
                    <Braces size={12} />
                    <span className="text-[9px] uppercase font-bold">Applied_State</span>
                  </div>
                  <div className="flex-1 overflow-auto">
                    <pre className="p-3 sm:p-4 text-[9px] sm:text-[10px] font-bold">
                      {JSON.stringify(liveConfigs[selectedWorkspace.id] || {}, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
              No workspace selected
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

