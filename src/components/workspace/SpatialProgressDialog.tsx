import { Html, Float, Billboard } from "@react-three/drei";
import { Button } from "../ui/button";
import { Play, Loader2, CheckCircle2, XCircle, AlertTriangle, ChevronDown } from "lucide-react";

interface SpatialProgressDialogProps {
  progressItems: Array<{ key: string; status: 'pending' | 'success' | 'error' | 'warning'; message?: string; inputData?: any }>;
  isExecuting: boolean;
  autoCloseProgress: boolean;
  selectedRequestKeys: Set<string>;
  expandedRequestKeys: Set<string>;
  group?: string;
  onExecute: () => void;
  onClose: () => void;
  onToggleSelect: (index: number) => void;
  onToggleExpand: (key: string) => void;
  setAutoCloseProgress: (value: boolean) => void;
}

export function SpatialProgressDialog({
  progressItems,
  isExecuting,
  autoCloseProgress,
  selectedRequestKeys,
  expandedRequestKeys,
  group,
  onExecute,
  onClose,
  onToggleSelect,
  onToggleExpand,
  setAutoCloseProgress,
}: SpatialProgressDialogProps) {
  return (
    <Billboard follow={true} position={[6.5, 1.5, -1.5]}>
      <Float speed={0} rotationIntensity={0} floatIntensity={0}>
        <Html transform occlude={false} distanceFactor={1.5} center style={{ transformStyle: 'preserve-3d' }}>
          <style>{`
            .spatial-progress-scroll::-webkit-scrollbar {
              width: 8px;
            }
            .spatial-progress-scroll::-webkit-scrollbar-track {
              background: rgba(0, 0, 0, 0.1);
              border-radius: 4px;
            }
            .spatial-progress-scroll::-webkit-scrollbar-thumb {
              background: rgba(100, 100, 100, 0.5);
              border-radius: 4px;
            }
            .spatial-progress-scroll::-webkit-scrollbar-thumb:hover {
              background: rgba(100, 100, 100, 0.7);
            }
          `}</style>
          <div className="w-[400px] h-[600px] flex flex-col pointer-events-auto bg-card border-primary/20 rounded-[24px] shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-primary/10 bg-primary/5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[10px] font-black uppercase tracking-widest text-primary/60">
                  {isExecuting ? 'Running Workspace' : 'Prepare to Run Workspace'}
                </h2>
              </div>
              <p className="text-[9px] text-muted-foreground mt-1">
                {isExecuting ? 'Progress of API requests' : 'Review and execute HTTP requests'}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-hidden spatial-progress-scroll">
              <div className="p-4 space-y-2">
                {progressItems.map((item, index) => {
                  const isExpanded = expandedRequestKeys.has(item.key);
                  const isSelected = selectedRequestKeys.has(item.key);

                  return (
                    <div key={item.key} className={`rounded-md bg-gray-100 color overflow-hidden ${isSelected ? 'border-primary/50' : 'border-border/30'}`}>
                      <div className="w-full flex items-center gap-3 p-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(index)}
                          disabled={isExecuting}
                          className="h-4 w-4 rounded border-input cursor-pointer disabled:cursor-not-allowed"
                        />
                        <button
                          onClick={() => onToggleExpand(item.key)}
                          className="flex-1 flex items-center gap-3 text-left hover:opacity-80 transition-opacity"
                        >
                          <span className="text-xs font-bold text-muted-foreground min-w-[20px]">
                            {index + 1}.
                          </span>
                          <div className="flex-shrink-0">
                            {item.status === 'pending' && !isExecuting && (
                              <Loader2 size={16} className="text-muted-foreground" />
                            )}
                            {item.status === 'pending' && isExecuting && isSelected && (
                              <Loader2 size={16} className="text-blue-500 animate-spin" />
                            )}
                            {item.status === 'pending' && isExecuting && !isSelected && (
                              <Loader2 size={16} className="text-muted-foreground" />
                            )}
                            {item.status === 'success' && (
                              <CheckCircle2 size={16} className="text-green-500" />
                            )}
                            {item.status === 'warning' && (
                              <AlertTriangle size={16} className="text-orange-500" />
                            )}
                            {item.status === 'error' && (
                              <XCircle size={16} className="text-red-500" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-foreground">/api/{group ? `${group}/` : ''}{item.key}</p>
                            {item.message && (
                              <p className="text-xs text-muted-foreground">{item.message}</p>
                            )}
                          </div>
                          <ChevronDown
                            size={16}
                            className={`flex-shrink-0 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>
                      {isExpanded && item.inputData !== undefined && (
                        <div className="border-t border-border/20 p-3 bg-gray-100">
                          <p className="text-xs text-muted-foreground mb-2 font-semibold">Input Config:</p>
                          <pre className="text-xs bg-muted/50 p-2 rounded border border-border/20 overflow-x-auto max-h-40 overflow-y-auto text-foreground/70">
                            {JSON.stringify(item.inputData, null, 2)}
                          </pre>
                          {item.message && (
                            <div className="mt-2">
                              <p className="text-xs text-muted-foreground mb-2 font-semibold">Server response:</p>
                              <pre className="text-xs bg-muted/50 p-2 rounded border border-border/20 overflow-x-auto max-h-40 overflow-y-auto text-foreground/70">
                                {item.message}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-primary/10 bg-primary/5 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="autoClose3D"
                  checked={autoCloseProgress}
                  onChange={(e) => setAutoCloseProgress(e.target.checked)}
                  className="h-4 w-4 rounded border border-input cursor-pointer"
                  disabled={isExecuting}
                />
                <label htmlFor="autoClose3D" className="text-sm text-muted-foreground cursor-pointer">
                  Auto-close when done
                </label>
              </div>
              <div className="flex gap-2">
                {!isExecuting && progressItems.every(item => item.status === 'pending') && (
                  <Button
                    onClick={onExecute}
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white text-xs"
                    disabled={selectedRequestKeys.size === 0}
                  >
                    <Play size={14} className="mr-2" />
                    Execute ({selectedRequestKeys.size})
                  </Button>
                )}
                <Button
                  onClick={onClose}
                  variant={(!isExecuting && progressItems.every(item => item.status === 'pending')) ? "secondary" : "default"}
                  className={`${(!isExecuting && progressItems.every(item => item.status === 'pending')) ? 'flex-1' : 'w-full'} text-xs`}
                  disabled={isExecuting}
                >
                  {isExecuting ? 'Running...' : (!isExecuting && progressItems.every(item => item.status === 'pending')) ? 'Cancel' : 'Close'}
                </Button>
              </div>
            </div>
          </div>
        </Html>
      </Float>
    </Billboard>
  );
}
