import { ScrollArea } from "../ui/scroll-area";
import { Button } from "../ui/button";
import { useStore } from "../../store/useStore";
import { Plus, Minus } from "lucide-react";

export function SchemaRegistry() {
  const workspaces = useStore((state) => state.workspaces);
  const updateViewportLayout = useStore((state) => state.updateViewportLayout);

  const handleRowsIncrease = (workspaceId: string, currentRows: number, cols: number) => {
    const newValue = Math.min(currentRows + 1, 5);
    updateViewportLayout(workspaceId, newValue, cols);
  };

  const handleRowsDecrease = (workspaceId: string, currentRows: number, cols: number) => {
    const newValue = Math.max(currentRows - 1, 1);
    updateViewportLayout(workspaceId, newValue, cols);
  };

  const handleColsIncrease = (workspaceId: string, rows: number, currentCols: number) => {
    const newValue = Math.min(currentCols + 1, 5);
    updateViewportLayout(workspaceId, rows, newValue);
  };

  const handleColsDecrease = (workspaceId: string, rows: number, currentCols: number) => {
    const newValue = Math.max(currentCols - 1, 1);
    updateViewportLayout(workspaceId, rows, newValue);
  };

  return (
    <div className="w-full h-full flex flex-col bg-background p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold mb-2">Workspace Layouts</h1>
        <p className="text-sm text-muted-foreground">
          Manage viewport grid configuration for each workspace.
        </p>
      </div>

      <ScrollArea className="flex-1 border rounded-lg bg-muted/20">
        <div className="p-6 space-y-6">
          {workspaces.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No workspaces available
            </div>
          ) : (
            workspaces.map((workspace) => {
              const layout = workspace.metadata?.viewportLayout || { gridRows: 1, gridCols: 1 };
              return (
                <div key={workspace.id} className="space-y-3 border border-border/50 rounded-lg p-4 bg-background/50">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">{workspace.title}</h3>
                      <p className="text-xs font-mono text-muted-foreground">{workspace.id}</p>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {layout.gridRows} × {layout.gridCols} grid
                    </div>
                  </div>

                  <div className="grid gap-6 md:grid-cols-2">
                    {/* Rows */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-muted-foreground uppercase">Rows</label>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleRowsDecrease(workspace.id, layout.gridRows, layout.gridCols)}
                          disabled={layout.gridRows === 1}
                          className="h-8 w-8 p-0"
                        >
                          <Minus className="h-4 w-4" />
                        </Button>
                        <div className="flex-1 flex justify-center">
                          <span className="text-lg font-bold text-foreground min-w-[30px] text-center">
                            {layout.gridRows}
                          </span>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleRowsIncrease(workspace.id, layout.gridRows, layout.gridCols)}
                          disabled={layout.gridRows === 5}
                          className="h-8 w-8 p-0"
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Columns */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-muted-foreground uppercase">Columns</label>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleColsDecrease(workspace.id, layout.gridRows, layout.gridCols)}
                          disabled={layout.gridCols === 1}
                          className="h-8 w-8 p-0"
                        >
                          <Minus className="h-4 w-4" />
                        </Button>
                        <div className="flex-1 flex justify-center">
                          <span className="text-lg font-bold text-foreground min-w-[30px] text-center">
                            {layout.gridCols}
                          </span>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleColsIncrease(workspace.id, layout.gridRows, layout.gridCols)}
                          disabled={layout.gridCols === 5}
                          className="h-8 w-8 p-0"
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

