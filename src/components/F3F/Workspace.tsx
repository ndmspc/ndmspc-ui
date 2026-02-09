import React from "react";
import { Layout, Code2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

interface WorkspaceProps {
  liveJson: any;
  activeTitle: string;
}

export function Workspace({ liveJson }: WorkspaceProps) {
  return (
    <Tabs defaultValue="canvas" className="w-full h-full flex flex-col">
      <div className="mb-4">
        <TabsList className="bg-background/80 border h-9 shadow-sm backdrop-blur-sm">
          <TabsTrigger value="canvas" className="h-7 px-4 gap-2 text-xs uppercase font-bold">
            <Layout className="h-3.5 w-3.5" /> Viewport
          </TabsTrigger>
          <TabsTrigger value="output" className="h-7 px-4 gap-2 text-xs uppercase font-bold">
            <Code2 className="h-3.5 w-3.5" /> JSON Output
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="canvas" className="flex-1 mt-0 outline-none">
        <div className="w-full h-full rounded-xl bg-card border border-border shadow-inner flex flex-col items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 opacity-[0.05] dark:opacity-[0.1] pointer-events-none"
            style={{ backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)', backgroundSize: '24px 24px' }}
          />
          <div className="text-center z-10 select-none">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-2">Static Viewport</p>
            <div className="text-2xl font-black tracking-tighter uppercase italic opacity-20">Engine_Idle</div>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="output" className="flex-1 mt-0 outline-none">
        <div className="w-full h-full border border-border rounded-xl bg-card p-8 overflow-auto shadow-inner transition-colors">
          <pre className="text-xs font-mono leading-relaxed text-foreground">
            {liveJson ? JSON.stringify(liveJson, null, 2) : "// WAITING..."}
          </pre>
        </div>
      </TabsContent>
    </Tabs>
  );
}
