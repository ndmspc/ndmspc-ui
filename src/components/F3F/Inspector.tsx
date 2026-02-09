import React from "react";
import { SidebarForm } from "./SidebarForm";
import { ScrollArea } from "../ui/scroll-area";
import { Button } from "../ui/button";
import { Upload } from "lucide-react";

export function Inspector({ activeWorkspace, onFormChange, onExport, initialValues, onFileUpload }: any) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="p-4 border-b border-border bg-muted/20">
        <h1 className="text-[10px] font-bold uppercase tracking-widest text-primary truncate">
          {activeWorkspace.title}
        </h1>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-4 min-w-[280px]">
          {activeWorkspace.id === 'loader' ? (
            <div className="space-y-6">
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-border rounded-xl cursor-pointer hover:bg-muted/50 transition-all group">
                <Upload className="h-6 w-6 mb-2 opacity-20 group-hover:text-primary transition-all" />
                <span className="text-[9px] uppercase font-black">Drop JSON Schema</span>
                <input type="file" className="hidden" accept=".json" onChange={onFileUpload} />
              </label>
            </div>
          ) : (
            <SidebarForm
              key={activeWorkspace.id}
              schema={activeWorkspace}
              initialValues={initialValues}
              onChange={onFormChange}
              onExport={onExport}
            />
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

