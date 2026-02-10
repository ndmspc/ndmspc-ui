
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { PanelLeftClose, PanelLeftOpen, FileUp, LayoutDashboard, Box as LucideBox } from "lucide-react";

interface RailProps {
  isExpanded: boolean;
  setIsExpanded: (val: boolean) => void;
  activeWorkspaceId: string;
  setActiveWorkspace: (ws: any) => void;
  dynamicSchemas: any[];
  loaderWorkspace: any;
  isSpatialMode?: boolean;
  setIsSpatialMode?: (val: boolean) => void;
}

export function Rail({
  isExpanded,
  setIsExpanded,
  activeWorkspaceId,
  setActiveWorkspace,
  dynamicSchemas,
  loaderWorkspace,
  isSpatialMode,
  setIsSpatialMode
}: RailProps) {
  return (
    <div className="w-[72px] border-r border-border flex flex-col items-center bg-muted/5 shrink-0 h-full">
      <div className="flex flex-col items-center py-4 gap-4">
      <Button variant="ghost" size="icon" onClick={() => setIsExpanded(!isExpanded)} className="mb-2">
        {isExpanded ? <PanelLeftClose className="h-4 w-4 opacity-50" /> : <PanelLeftOpen className="h-4 w-4 text-primary" />}
      </Button>

      <Button
        variant="ghost" size="icon"
        onClick={() => setActiveWorkspace(loaderWorkspace)}
        className={`h-12 w-12 rounded-full border-2 transition-all ${activeWorkspaceId === 'loader' ? 'bg-primary text-primary-foreground border-primary shadow-md' : 'text-muted-foreground border-transparent'
          }`}
      >
        <FileUp className="h-5 w-5" />
      </Button>

      <div className="h-[1px] w-8 bg-border" />
      </div>

      <ScrollArea className="flex-1 w-full">
        <div className="flex flex-col items-center gap-4 py-2">
          {dynamicSchemas.map((item) => {
            const isActive = activeWorkspaceId === item.id;
            const initials = (item.initials || item.title.substring(0, 2)).toUpperCase();
            return (
              <Button
                key={item.id}
                variant="ghost"
                onClick={() => setActiveWorkspace(item)}
                className={`h-12 w-12 rounded-full border-2 p-0 transition-all ${isActive ? "bg-primary text-primary-foreground border-primary shadow-md scale-105" : "text-muted-foreground border-transparent hover:border-border"
                  }`}
              >
                <span className="text-[13px] font-black tracking-tighter">{initials}</span>
              </Button>
            );
          })}
        </div>
      </ScrollArea>

      {setIsSpatialMode !== undefined && (
        <div className="flex flex-col items-center py-4 gap-2 mt-auto">
          <div className="h-[1px] w-8 bg-border" />
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => setIsSpatialMode(!isSpatialMode)} 
            className={`h-12 w-12 rounded-full transition-all ${isSpatialMode ? "bg-primary text-primary-foreground shadow-lg" : "opacity-50 hover:opacity-100"}`}
          >
            {isSpatialMode ? <LayoutDashboard size={18} /> : <LucideBox size={18} />}
          </Button>
        </div>
      )}    </div>
  );
}
