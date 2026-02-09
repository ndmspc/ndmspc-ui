import React from "react";
import { Html, Float, Billboard } from "@react-three/drei";
import { SidebarForm } from "./SidebarForm";
import { ScrollArea } from "../ui/scroll-area";
import { Upload } from "lucide-react";

export function SpatialInspector({
  activeWorkspace,
  onFormChange,
  onFileUpload,
  onExport,
  liveJson // New Prop: receives current applied state from the store
}: any) {
  return (
    <Billboard follow={true} position={[3, 0, 0]}>
      <Float speed={2} rotationIntensity={0.1} floatIntensity={0.2}>
        <Html transform occlude={false} distanceFactor={1.5} center style={{ transformStyle: 'preserve-3d' }}>
          <div className="w-[320px] h-[500px] flex flex-col pointer-events-auto bg-card border-2 border-primary/20 rounded-[24px] shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-primary/10 bg-primary/5">
              <h2 className="text-[10px] font-black uppercase tracking-widest text-primary/60">
                Spatial_Node // {activeWorkspace.title}
              </h2>
            </div>
            <ScrollArea className="flex-1 p-4 bg-card">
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
                />
              )}
            </ScrollArea>
          </div>
        </Html>
      </Float>
    </Billboard>
  );
}
