
import { useState, useEffect } from "react";
import { Layout, Code2, ClipboardList } from "lucide-react";
import { Viewport } from "../workspace/Viewport";
import { useStore } from "../../store/useStore";
import { ViewportFormPanel } from "../forms/ViewportFormPanel";

const WORKSPACE_TAB = {
  VIEWPORT: "viewport",
  FORM: "form",
  OUTPUT: "output",
} as const;

type WorkspaceTab = typeof WORKSPACE_TAB[keyof typeof WORKSPACE_TAB];

interface WorkspaceProps {
  liveJson: any;
  activeTitle: string;
  workspaceId?: string;
  sceneProps?: Record<string, any>;
}

export function Workspace({
  liveJson,
  workspaceId = "default",
  sceneProps,
}: WorkspaceProps) {
  const workspaces = useStore((state: any) => state.workspaces);
  const updateViewportLayout = useStore((state: any) => state.updateViewportLayout);

  const workspace = workspaces.find((ws: any) => ws.id === workspaceId);
  const hasForm = Boolean(workspace?.form?.properties);
  // Read layout and padTabs from metadata.viewport to match schema
  const layout = workspace?.metadata?.viewport?.layout || { gridRows: 1, gridCols: 1 };
  const padTabs = workspace?.metadata?.viewport?.padTabs || {};
  const [gridRows, setGridRows] = useState(layout.gridRows);
  const [gridCols, setGridCols] = useState(layout.gridCols);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(WORKSPACE_TAB.VIEWPORT);
  const [maxPads, setMaxPads] = useState(layout.gridRows * layout.gridCols);

  // Update local state when store layout changes
  useEffect(() => {
    setGridRows(layout.gridRows);
    setGridCols(layout.gridCols);
    setMaxPads(layout.gridRows * layout.gridCols);
  }, [layout.gridRows, layout.gridCols]);

  useEffect(() => {
    if (activeTab === WORKSPACE_TAB.FORM && !hasForm) {
      setActiveTab(WORKSPACE_TAB.VIEWPORT);
    }
  }, [activeTab, hasForm]);

  const totalPads = gridRows * gridCols;
  // Always reserve maxPads pads, regardless of grid size
  const padIds = Array.from({ length: Math.max(1, maxPads) }, (_, i) => `pad${i + 1}`);

  const handleRowsIncrease = () => {
    const newValue = Math.min(gridRows + 1, 5);
    setGridRows(newValue);
    updateViewportLayout(workspaceId, newValue, gridCols);
  };

  const handleRowsDecrease = () => {
    const newValue = Math.max(gridRows - 1, 1);
    setGridRows(newValue);
    updateViewportLayout(workspaceId, newValue, gridCols);
  };

  const handleColsIncrease = () => {
    const newValue = Math.min(gridCols + 1, 5);
    setGridCols(newValue);
    updateViewportLayout(workspaceId, gridRows, newValue);
  };

  const handleColsDecrease = () => {
    const newValue = Math.max(gridCols - 1, 1);
    setGridCols(newValue);
    updateViewportLayout(workspaceId, gridRows, newValue);
  };

  return (
    <div className="w-full h-full min-h-0 flex flex-col">
      <div className="mb-2 md:mb-4">
        <div className="inline-flex h-8 md:h-9 items-center justify-center rounded-md bg-background/80 p-1 text-muted-foreground border shadow-sm backdrop-blur-sm">
          <button
            onClick={() => setActiveTab(WORKSPACE_TAB.VIEWPORT)}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
              activeTab === WORKSPACE_TAB.VIEWPORT ? "bg-background text-foreground shadow-sm" : ""
            }`}
          >
            <Layout className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">Viewport</span><span className="sm:hidden">View</span>
          </button>
          {/* <button
            onClick={() => setActiveTab("spatial")}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all ${
              activeTab === "spatial" ? "bg-background text-foreground shadow-sm" : ""
            }`}
          >
            <LucideBox className="h-3 w-3 md:h-3.5 md:w-3.5" />
            <span className="hidden sm:inline">3D</span>
          </button> */}
          {/* Data Stream removed */}
          {hasForm && (
            <button
              onClick={() => setActiveTab(WORKSPACE_TAB.FORM)}
              className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
                activeTab === WORKSPACE_TAB.FORM ? "bg-background text-foreground shadow-sm" : ""
              }`}
            >
              <ClipboardList className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span>Form</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab(WORKSPACE_TAB.OUTPUT)}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-2 md:px-4 h-6 md:h-7 gap-1 md:gap-2 text-[10px] md:text-xs font-bold uppercase ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
              activeTab === WORKSPACE_TAB.OUTPUT ? "bg-background text-foreground shadow-sm" : ""
            }`}
          >
            <Code2 className="h-3 w-3 md:h-3.5 md:w-3.5" /> <span className="hidden sm:inline">JSON Output</span><span className="sm:hidden">JSON</span>
          </button>
        </div>
      </div>

      {/* Render all content but hide inactive ones */}
      <div className={`flex-1 min-h-0 flex flex-col ${activeTab === WORKSPACE_TAB.VIEWPORT ? "" : "hidden"}`}>
        <Viewport
          key={workspaceId}
          workspaceId={workspaceId}
          gridRows={gridRows}
          gridCols={gridCols}
          totalPads={totalPads}
          padIds={padIds}
          maxPads={maxPads}
          padTabs={padTabs}
          onRowsIncrease={handleRowsIncrease}
          onRowsDecrease={handleRowsDecrease}
          onColsIncrease={handleColsIncrease}
          onColsDecrease={handleColsDecrease}
          onMaxPadsChange={setMaxPads}
          sceneProps={sceneProps}

          // Pass workspaceConfig to child components
        />
      </div>

      {/* Data Stream viewer removed */}

      {hasForm && (
        <div className={`flex-1 min-h-0 ${activeTab === WORKSPACE_TAB.FORM ? "" : "hidden"}`}>
          <ViewportFormPanel
            workspace={workspace}
            workspaceId={workspaceId}
            liveJson={liveJson}
            onFormChange={sceneProps?.onFormChange}
          />
        </div>
      )}

      <div className={`flex-1 min-h-0 ${activeTab === WORKSPACE_TAB.OUTPUT ? "" : "hidden"}`}>
        <div className="w-full h-full border border-border rounded-lg md:rounded-xl bg-card p-3 md:p-8 overflow-auto shadow-inner transition-colors">
          <pre className="text-[10px] md:text-xs font-mono leading-relaxed text-foreground">
            {liveJson ? JSON.stringify(liveJson, null, 2) : "// WAITING..."}
          </pre>
        </div>
      </div>
      {/* <div
        className="flex-1 relative"
        style={
          activeTab !== "spatial"
            ? { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0, pointerEvents: "none" }
            : {}
        }
      >
        <Canvas
          frameloop="always"
          gl={{ antialias: true, alpha: true }}
          onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
          camera={{ position: [5, 2, 5], fov: 45 }}
          style={{ width: "100%", height: "100%" }}
        >
          <Scene
            isSpatialMode={true}
            {...sceneProps}
          />
        </Canvas>
      </div> */}

    </div>
  );
}

