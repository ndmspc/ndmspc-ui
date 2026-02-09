import React from "react";
import { useStore } from "../../store/useStore";
import { ScrollArea } from "../ui/scroll-area";
import { Database, Braces, FileCode, DownloadCloud } from "lucide-react";
import { Button } from "../ui/button";

export function StateManager({ onExport }: { onExport: (id: string) => void }) {
  const { workspaces, liveConfigs } = useStore();

  return (
    <div className="flex flex-col h-full bg-card font-mono border border-border rounded-xl overflow-hidden shadow-2xl backdrop-blur-md">
      <div className="p-4 border-b bg-muted/50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-primary" />
          <span className="text-[11px] font-black uppercase tracking-widest text-primary">Global_Registry_Explorer</span>
        </div>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-6 space-y-12">
          {workspaces.map((ws) => (
            <div key={ws.id} className="space-y-4">
              <div className="flex items-center justify-between border-b pb-2 border-primary/10">
                <span className="text-sm font-black uppercase italic">{ws.title}</span>
                <Button variant="outline" size="sm" className="h-6 text-[9px] uppercase gap-2" onClick={() => onExport(ws.id)}>
                  <DownloadCloud size={12} /> Export Schema
                </Button>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="flex flex-col border border-border/50 rounded-lg bg-muted/10 overflow-hidden">
                  <div className="p-2 border-b bg-muted/30 flex items-center gap-2"><FileCode size={12} /><span className="text-[9px] uppercase font-bold opacity-60">Schema_Definition</span></div>
                  <pre className="p-4 text-[10px] text-primary/60 overflow-auto max-h-[300px]">{JSON.stringify({ properties: ws.properties }, null, 2)}</pre>
                </div>
                <div className="flex flex-col border border-primary/20 rounded-lg bg-primary/[0.02] overflow-hidden">
                  <div className="p-2 border-b bg-primary/5 flex items-center gap-2 text-primary"><Braces size={12} /><span className="text-[9px] uppercase font-bold">Applied_State</span></div>
                  <pre className="p-4 text-[10px] font-bold overflow-auto max-h-[300px]">{JSON.stringify(liveConfigs[ws.id] || {}, null, 2)}</pre>
                </div>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

