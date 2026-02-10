
import { useStore } from "../../store/useStore";
import { ScrollArea } from "../ui/scroll-area";
import { Database, Braces, FileCode, DownloadCloud } from "lucide-react";
import { Button } from "../ui/button";

export function StateManager({ onExport }: { onExport: (id: string) => void }) {
  const { workspaces, liveConfigs } = useStore();

  return (
    <div className="flex flex-col h-full bg-card font-mono border border-border rounded-xl overflow-hidden shadow-2xl backdrop-blur-md">
      <div className="p-3 sm:p-4 border-b bg-muted/50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-primary" />
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-primary">Global_Registry_Explorer</span>
        </div>
      </div>
      <ScrollArea className="flex-1 overflow-auto">
        <div className="p-3 sm:p-4 md:p-6 space-y-6 sm:space-y-8 md:space-y-12">
          {workspaces.map((ws) => (
            <div key={ws.id} className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between border-b pb-2 border-primary/10 flex-wrap gap-2">
                <span className="text-xs sm:text-sm font-black uppercase italic">{ws.title}</span>
                <Button variant="outline" size="sm" className="h-6 text-[8px] sm:text-[9px] uppercase gap-1 sm:gap-2" onClick={() => onExport(ws.id)}>
                  <DownloadCloud size={12} /> <span className="hidden sm:inline">Export Schema</span><span className="sm:hidden">Export</span>
                </Button>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
                <div className="flex flex-col border border-border/50 rounded-lg bg-muted/10 overflow-hidden">
                  <div className="p-2 border-b bg-muted/30 flex items-center gap-2"><FileCode size={12} /><span className="text-[9px] uppercase font-bold opacity-60">Schema_Definition</span></div>
                  <pre className="p-3 sm:p-4 text-[9px] sm:text-[10px] text-primary/60 overflow-auto max-h-[200px] sm:max-h-[250px] md:max-h-[300px]">{JSON.stringify({ title: ws.title, properties: ws.properties }, null, 2)}</pre>
                </div>
                <div className="flex flex-col border border-primary/20 rounded-lg bg-primary/[0.02] overflow-hidden">
                  <div className="p-2 border-b bg-primary/5 flex items-center gap-2 text-primary"><Braces size={12} /><span className="text-[9px] uppercase font-bold">Applied_State</span></div>
                  <pre className="p-3 sm:p-4 text-[9px] sm:text-[10px] font-bold overflow-auto max-h-[200px] sm:max-h-[250px] md:max-h-[300px]">{JSON.stringify(liveConfigs[ws.id] || {}, null, 2)}</pre>
                </div>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

