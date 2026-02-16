import { Html, Float, Billboard } from "@react-three/drei";
import { SidebarForm } from "../forms/SidebarForm";
import { Button } from "../ui/button";
import { Upload, Pencil, Trash2 } from "lucide-react";

export function SpatialInspector({
  activeWorkspace,
  onFormChange,
  onFileUpload,
  onExport,
  onRun,
  onRenameWorkspace,
  onDeleteWorkspace,
  liveJson,
  wsConnected = true,
  onConnectWs
}: any) {
  return (
    <Billboard follow={true} position={[2.5, 0, -1.5]}>
      <Float speed={0} rotationIntensity={0} floatIntensity={0}>
        <Html transform occlude={false} distanceFactor={1.5} center style={{ transformStyle: 'preserve-3d' }}>
          <style>{`
            .spatial-scroll::-webkit-scrollbar {
              width: 8px;
            }
            .spatial-scroll::-webkit-scrollbar-track {
              background: rgba(0, 0, 0, 0.1);
              border-radius: 4px;
            }
            .spatial-scroll::-webkit-scrollbar-thumb {
              background: rgba(100, 100, 100, 0.5);
              border-radius: 4px;
            }
            .spatial-scroll::-webkit-scrollbar-thumb:hover {
              background: rgba(100, 100, 100, 0.7);
            }
          `}</style>
          <div className="w-[340px] h-[600px] flex flex-col pointer-events-auto bg-card border-2 border-primary/20 rounded-[24px] shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-primary/10 bg-primary/5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[10px] font-black uppercase tracking-widest text-primary/60 truncate">
                  Spatial_Node // {activeWorkspace.title}
                </h2>
                {activeWorkspace.id !== "loader" && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={onRenameWorkspace}
                      className="h-5 w-5 text-primary/60 hover:text-primary"
                      aria-label="Rename workspace"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={onDeleteWorkspace}
                      className="h-5 w-5 text-primary/60 hover:text-destructive"
                      aria-label="Delete workspace"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-hidden spatial-scroll">
              <div className="p-4">
                {activeWorkspace.id === 'loader' ? (
                  <div className="space-y-6">
                    <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-border rounded-xl cursor-pointer hover:bg-muted/50 transition-all">
                      <Upload className="h-5 w-5 mb-2 opacity-20" /><span className="text-[9px] uppercase font-black px-4 text-center">Upload JSON</span>
                      <input type="file" className="hidden" accept=".json" onChange={onFileUpload} />
                    </label>
                  </div>
                ) : (
                  <SidebarForm
                    key={activeWorkspace.id}
                    schema={activeWorkspace}
                    initialValues={liveJson} // SYNC: Use the live state from store
                    onChange={onFormChange}
                    onExport={onExport}
                    onRun={onRun}
                    wsConnected={wsConnected}
                    onConnectWs={onConnectWs}
                    workspaceId={activeWorkspace.id}
                  />
                )}
              </div>
            </div>
          </div>
        </Html>
      </Float>
    </Billboard>
  );
}
