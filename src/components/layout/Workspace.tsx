
import { useState } from "react";
import { Layout, Code2, Radio } from "lucide-react";
import { DataStreamViewer } from "../workspace/DataStreamViewer";
import { Viewport } from "../workspace/Viewport";

interface WorkspaceProps {
  liveJson: any;
  activeTitle: string;
  onHeartbeat?: () => void;
  onConnectionEstablished?: () => void;
  onConnectionFailed?: (error: any) => void;
  onConnectionClosed?: () => void;
}

export function Workspace({ 
  liveJson, 
  onHeartbeat,
  onConnectionEstablished,
  onConnectionFailed,
  onConnectionClosed,
}: WorkspaceProps) {
  const [gridRows, setGridRows] = useState(2);
  const [gridCols, setGridCols] = useState(2);
  const [activeTab, setActiveTab] = useState("viewport");

  const totalPads = gridRows * gridCols;
  const padIds = Array.from({ length: totalPads }, (_, i) => `pad${i + 1}`);

  const handleRowsIncrease = () => setGridRows(prev => Math.min(prev + 1, 5));
  const handleRowsDecrease = () => setGridRows(prev => Math.max(prev - 1, 1));
  const handleColsIncrease = () => setGridCols(prev => Math.min(prev + 1, 5));
  const handleColsDecrease = () => setGridCols(prev => Math.max(prev - 1, 1));

  return (
    <div className="w-full h-full flex flex-col">
      <div className="mb-2 md:mb-4">
        <div className="inline-flex h-8 md:h-9 items-center justify-center rounded-md bg-background/80 p-1 text-muted-foreground border shadow-sm backdrop-blur-sm">
          <button
            onClick={() => setActiveTab("viewport")}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
              activeTab === "viewport" ? "bg-background text-foreground shadow-sm" : ""
            }`}
          >
            <Layout className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">Viewport</span><span className="sm:hidden">View</span>
          </button>
          <button
            onClick={() => setActiveTab("stream")}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
              activeTab === "stream" ? "bg-background text-foreground shadow-sm" : ""
            }`}
          >
            <Radio className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">Data Stream</span><span className="sm:hidden">Stream</span>
          </button>
          <button
            onClick={() => setActiveTab("output")}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
              activeTab === "output" ? "bg-background text-foreground shadow-sm" : ""
            }`}
          >
            <Code2 className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">JSON Output</span><span className="sm:hidden">JSON</span>
          </button>
        </div>
      </div>

      {/* Render all content but hide inactive ones */}
      <div className={`flex-1 flex flex-col ${activeTab === "viewport" ? "" : "hidden"}`}>
        <Viewport
          gridRows={gridRows}
          gridCols={gridCols}
          totalPads={totalPads}
          padIds={padIds}
          onRowsIncrease={handleRowsIncrease}
          onRowsDecrease={handleRowsDecrease}
          onColsIncrease={handleColsIncrease}
          onColsDecrease={handleColsDecrease}
        />
      </div>

      <div className={`flex-1 ${activeTab === "stream" ? "" : "hidden"}`}>
        <DataStreamViewer 
          onHeartbeat={onHeartbeat} 
          onConnectionEstablished={onConnectionEstablished}
          onConnectionFailed={onConnectionFailed}
          onConnectionClosed={onConnectionClosed}
        />
      </div>

      <div className={`flex-1 ${activeTab === "output" ? "" : "hidden"}`}>
        <div className="w-full h-full border border-border rounded-lg md:rounded-xl bg-card p-3 md:p-8 overflow-auto shadow-inner transition-colors">
          <pre className="text-[10px] md:text-xs font-mono leading-relaxed text-foreground">
            {liveJson ? JSON.stringify(liveJson, null, 2) : "// WAITING..."}
          </pre>
        </div>
      </div>
    </div>
  );
}

