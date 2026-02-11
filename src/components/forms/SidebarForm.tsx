import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { useForm, useFormContext } from "react-hook-form";
import { Check, RotateCcw, DownloadCloud, Play, ChevronsUpDown, ChevronsDownUp, Plus, Trash2 } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { Form, FormControl, FormField, FormItem, FormLabel } from "../ui/form";
import { Input } from "../ui/input";
import { Slider } from "../ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Button } from "../ui/button";

// Helper to generate all possible accordion keys
const getAllKeys = (properties: any, path = ""): string[] => {
  let keys: string[] = [];
  Object.entries(properties || {}).forEach(([key, prop]: [string, any]) => {
    const fieldName = path ? `${path}.${key}` : key;
    if (prop.type === "object") {
      keys.push(fieldName);
      keys = [...keys, ...getAllKeys(prop.properties, fieldName)];
    }
  });
  return keys;
};

const generateDefaults = (properties: any) => {
  if (!properties || typeof properties !== "object") return {};
  const defaults: any = {};
  Object.entries(properties).forEach(([key, prop]: [string, any]) => {
    if (prop.type === "object") {
      defaults[key] = generateDefaults(prop.properties || {});
    }
    else if (prop.type === "array") {
      // Handle array defaults
      if (prop.default) {
        defaults[key] = prop.default;
      } else if (prop.items?.type === "array") {
        // Array of arrays - initialize with empty array
        defaults[key] = [];
      } else {
        defaults[key] = [];
      }
    } else {
      if (prop.default !== undefined) defaults[key] = prop.default;
      else if (prop.type === "boolean") defaults[key] = false;
      else if (prop.enum?.length > 0) defaults[key] = prop.enum[0];
      else defaults[key] = prop.type === "number" ? 0 : "";
    }
  });
  return defaults;
};

const RecursiveTreeFields = ({
  properties,
  path = "",
  expandedKeys,
  onExpandedChange
}: {
  properties: any;
  path?: string;
  expandedKeys: string[];
  onExpandedChange: (keys: string[]) => void;
}) => {
  const { control } = useFormContext();
  if (!properties) return null;

  return (
    <div className="space-y-1">
      {Object.entries(properties).map(([key, prop]: [string, any]) => {
        const fieldName = path ? `${path}.${key}` : key;
        
        // Handle array of arrays
        if (prop.type === "array" && prop.items?.type === "array") {
          return (
            <ArrayOfArraysField
              key={fieldName}
              fieldName={fieldName}
              label={key}
              maxElements={prop.items?.items?.type === "integer" ? 3 : undefined}
              itemType={prop.items?.items?.type}
            />
          );
        }
        
        if (prop.type === "object") {
          return (
            <Accordion
              type="multiple"
              value={expandedKeys}
              onValueChange={onExpandedChange} // Allows manual toggle
              key={fieldName}
              className="w-full"
            >
              <AccordionItem value={fieldName} className="border-none">
                <AccordionTrigger className="py-2 hover:no-underline text-[11px] font-bold uppercase tracking-tight text-zinc-500 hover:text-primary transition-colors">
                  {key}
                </AccordionTrigger>
                <AccordionContent className="pl-3 border-l ml-1 space-y-3 pb-2 border-primary/10">
                  <RecursiveTreeFields
                    properties={prop.properties || {}}
                    path={fieldName}
                    expandedKeys={expandedKeys}
                    onExpandedChange={onExpandedChange}
                  />
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          );
        }
        return (
          <FormField
            key={fieldName}
            control={control}
            name={fieldName}
            render={({ field }) => (
              <FormItem className="mb-2">
                <div className={`flex gap-2 ${prop.type === "boolean" ? "flex-row items-center justify-between py-1" : "flex-col items-start space-y-1"}`}>
                  <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{key}</FormLabel>
                  <FormControl>
                    {prop.type === "boolean" ? <Switch checked={field.value} onCheckedChange={field.onChange} className="scale-75 origin-right" /> :
                      prop.format === "slider" ? <Slider className="py-2" min={prop.min ?? 0} max={prop.max ?? 100} value={[field.value ?? 0]} onValueChange={(val) => field.onChange(val[0])} /> :
                        prop.format === "select" ? (
                          <Select onValueChange={field.onChange} value={field.value ?? ""}>
                            <SelectTrigger className="h-7 text-[10px] px-2 bg-muted/30 border-none rounded-sm shadow-none"><SelectValue placeholder="..." /></SelectTrigger>
                            <SelectContent>{prop.enum?.map((v: string) => <SelectItem key={v} value={v} className="text-[10px] uppercase">{v}</SelectItem>)}</SelectContent>
                          </Select>
                        ) : <Input {...field} value={field.value ?? ""} type={prop.type === "number" ? "number" : "text"} className="h-7 text-[10px] px-2 bg-muted/30 border-none rounded-sm" />}
                  </FormControl>
                </div>
              </FormItem>
            )}
          />
        );
      })}
    </div>
  );
};

const ArrayOfArraysField = ({ fieldName, label, maxElements }: any) => {
  const { control, watch, setValue } = useFormContext();
  const arrayValue = watch(fieldName) || [];

  const addLevel = () => {
    const newArray = [...arrayValue, []];
    setValue(fieldName, newArray);
  };

  const removeLevel = (levelIndex: number) => {
    const newArray = arrayValue.filter((_: any, i: number) => i !== levelIndex);
    setValue(fieldName, newArray);
  };

  const addItemToLevel = (levelIndex: number) => {
    const newArray = [...arrayValue];
    if (!newArray[levelIndex]) newArray[levelIndex] = [];
    if (newArray[levelIndex].length < (maxElements || 10)) {
      newArray[levelIndex].push(0);
      setValue(fieldName, newArray);
    }
  };

  const removeItemFromLevel = (levelIndex: number, itemIndex: number) => {
    const newArray = [...arrayValue];
    newArray[levelIndex].splice(itemIndex, 1);
    setValue(fieldName, newArray);
  };

  return (
    <div className="space-y-2 p-2 rounded-sm bg-muted/20 border border-border/20">
      <div className="flex items-center justify-between">
        <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{label}</FormLabel>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={addLevel}
          className="h-5 w-5 p-0 hover:bg-primary/10"
        >
          <Plus size={12} />
        </Button>
      </div>
      
      <div className="space-y-2">
        {Array.isArray(arrayValue) && arrayValue.map((level: any, levelIndex: number) => (
          <div key={levelIndex} className="space-y-1">
            <div className="flex items-center gap-2 px-2 py-1 rounded bg-background/50 border border-border/30">
              <span className="text-[9px] text-muted-foreground font-bold min-w-max">Level {levelIndex + 1}:</span>
              <div className="flex-1 flex gap-1 flex-wrap items-center">
                {Array.isArray(level) && level.map((_item: any, itemIndex: number) => (
                  <div key={itemIndex} className="flex items-center gap-1">
                    <FormField
                      control={control}
                      name={`${fieldName}.${levelIndex}.${itemIndex}`}
                      render={({ field }) => (
                        <FormControl>
                          <Input
                            {...field}
                            type="number"
                            onChange={(e) => field.onChange(parseInt(e.target.value) || 0)}
                            className="h-5 w-12 text-[9px] px-1 bg-muted/50 border-border/50 rounded"
                          />
                        </FormControl>
                      )}
                    />
                    {level.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => removeItemFromLevel(levelIndex, itemIndex)}
                        className="h-4 w-4 p-0 hover:text-red-500"
                      >
                        <Trash2 size={10} />
                      </Button>
                    )}
                  </div>
                ))}
                {(!level || level.length < (maxElements || 10)) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => addItemToLevel(levelIndex)}
                    className="h-4 w-4 p-0 hover:bg-primary/10"
                  >
                    <Plus size={10} />
                  </Button>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => removeLevel(levelIndex)}
                className="h-4 w-4 p-0 hover:text-red-500"
              >
                <Trash2 size={10} />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export function SidebarForm({ schema, onChange, initialValues, onExport, onRun, wsConnected = true, onConnectWs }: any) {
  const schemaDefaults = useMemo(() => generateDefaults(schema?.properties || {}), [schema]);
  const allAccordionKeys = useMemo(() => getAllKeys(schema?.properties || {}), [schema]);

  // 1. Initialize with all keys to start EXPANDED
  const [expandedKeys, setExpandedKeys] = useState<string[]>(allAccordionKeys);
  
  // Track pending run when connecting
  const pendingRunSchemaIdRef = useRef<string | null>(null);
  
  const handleRunClick = useCallback((schemaId: string) => {
    if (!wsConnected) {
      // Store the schema ID for when connection completes
      pendingRunSchemaIdRef.current = schemaId;
      // Initiate connection
      onConnectWs?.();
    } else {
      // Already connected, run immediately
      onRun?.(schemaId);
    }
  }, [wsConnected, onRun, onConnectWs]);
  
  // When connection succeeds, run the pending operation
  useEffect(() => {
    if (wsConnected && pendingRunSchemaIdRef.current) {
      const schemaId = pendingRunSchemaIdRef.current;
      pendingRunSchemaIdRef.current = null;
      // Defer by a tick to ensure connection is fully settled
      setTimeout(() => {
        onRun?.(schemaId);
      }, 100);
    }
  }, [wsConnected, onRun]);

  // Use schema defaults if initialValues is empty or undefined
  const currentApplied = useMemo(() => {
    // If initialValues is provided AND not empty, use it
    if (initialValues && Object.keys(initialValues).length > 0) {
      return initialValues;
    }
    // Otherwise use schema defaults
    return schemaDefaults;
  }, [initialValues, schemaDefaults]);
  
  const form = useForm({ defaultValues: currentApplied, values: currentApplied });
  const { isDirty } = form.formState;

  // Reset form when schema defaults change (e.g., after WebSocket schema update)
  useEffect(() => {
    form.reset(currentApplied);
  }, [schemaDefaults, form]);

  // Keep all sections expanded when schema updates (e.g., reshape added)
  useEffect(() => {
    setExpandedKeys(allAccordionKeys);
  }, [allAccordionKeys]);

  const toggleAll = () => {
    if (expandedKeys.length > 0) {
      setExpandedKeys([]);
    } else {
      setExpandedKeys(allAccordionKeys);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((d) => { onChange(d); form.reset(d); })} className="space-y-4">

        {/* COLLAPSE/EXPAND ALL ACTION */}
        {allAccordionKeys.length > 0 && (
          <div className="flex justify-end border-b border-border/50 pb-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleAll}
              className="h-6 px-2 text-[9px] uppercase font-bold text-muted-foreground gap-1 hover:text-primary transition-colors"
            >
              {expandedKeys.length > 0 ? (
                <> <ChevronsDownUp size={12} /> Collapse All </>
              ) : (
                <> <ChevronsUpDown size={12} /> Expand All </>
              )}
            </Button>
          </div>
        )}

        <RecursiveTreeFields
          properties={schema?.properties}
          expandedKeys={expandedKeys}
          onExpandedChange={setExpandedKeys}
        />

        <div className="flex flex-col gap-2 pt-4">
          <Button type="submit" size="sm" disabled={!isDirty} className="w-full h-8 rounded-full text-[10px] uppercase font-black shadow-lg disabled:opacity-30">
            <Check size={12} className="mr-2" /> Apply
          </Button>
          {onRun && (
            <Button type="button" variant="default" size="sm" onClick={() => handleRunClick(schema.id)} className={`w-full h-8 rounded-full text-[10px] uppercase font-black text-white ${wsConnected ? 'bg-green-600 hover:bg-green-700' : 'bg-amber-600 hover:bg-amber-700'}`}>
              <Play size={11} className="mr-2" /> {wsConnected ? 'Run' : 'Connect & Run'}
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={() => form.reset(schemaDefaults)} className="w-full h-8 rounded-full text-[9px] uppercase font-bold text-muted-foreground hover:text-primary">
            <RotateCcw size={10} className="mr-2" /> Reset Defaults
          </Button>
          {onExport && (
            <Button type="button" variant="outline" size="sm" onClick={() => onExport(schema.id)} className="w-full h-8 rounded-full text-[9px] uppercase font-bold border-dashed border-primary/20 hover:bg-primary/5">
              <DownloadCloud size={11} className="mr-2" /> Export Workspace
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
}

