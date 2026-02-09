
import { Layout, Code2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

interface WorkspaceProps {
  liveJson: any;
  activeTitle: string;
}

export function Workspace({ liveJson }: WorkspaceProps) {
  return (
    <Tabs defaultValue="canvas" className="w-full h-full flex flex-col">
      <div className="mb-2 md:mb-4">
        <TabsList className="bg-background/80 border h-8 md:h-9 shadow-sm backdrop-blur-sm">
          <TabsTrigger value="canvas" className="h-6 md:h-7 px-2 md:px-4 gap-1 md:gap-2 text-[10px] md:text-xs uppercase font-bold">
            <Layout className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">Viewport</span><span className="sm:hidden">View</span>
          </TabsTrigger>
          <TabsTrigger value="output" className="h-6 md:h-7 px-2 md:px-4 gap-1 md:gap-2 text-[10px] md:text-xs uppercase font-bold">
            <Code2 className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">JSON Output</span><span className="sm:hidden">JSON</span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="canvas" className="flex-1 mt-0 outline-none">
        <div className="w-full h-full rounded-lg md:rounded-xl bg-card border border-border shadow-inner flex flex-col items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 opacity-[0.05] dark:opacity-[0.1] pointer-events-none"
            style={{ backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)', backgroundSize: '24px 24px' }}
          />
          <div className="text-center z-10 select-none px-4">
            <p className="text-[9px] md:text-[10px] uppercase tracking-[0.15em] md:tracking-[0.2em] text-muted-foreground mb-1 md:mb-2">Static Viewport</p>
            <div className="text-lg md:text-2xl font-black tracking-tighter uppercase italic opacity-20">Engine_Idle</div>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="output" className="flex-1 mt-0 outline-none">
        <div className="w-full h-full border border-border rounded-lg md:rounded-xl bg-card p-3 md:p-8 overflow-auto shadow-inner transition-colors">
          <pre className="text-[10px] md:text-xs font-mono leading-relaxed text-foreground">
            {liveJson ? JSON.stringify(liveJson, null, 2) : "// WAITING..."}
          </pre>
        </div>
      </TabsContent>
    </Tabs>
  );
}
