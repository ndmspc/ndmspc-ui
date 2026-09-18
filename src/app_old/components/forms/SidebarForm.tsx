import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { InfoTooltip } from "../ui/info-tooltip";
import { useStore } from "../../store/useStore";
import { useConnectionStore } from "../../store/useConnectionStore";
import { useForm, useFormContext } from "react-hook-form";
import { Check, RotateCcw, DownloadCloud, Play, ChevronsUpDown, ChevronsDownUp, Plus, Trash2 } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { FormProvider, FormControl, FormField, FormItem, FormLabel } from "../ui/form";
import { Input } from "../ui/input";
import { Slider } from "../ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
} from "../ui/dropdown-menu";

// Helper to generate all possible accordion keys
const getAllKeys = (properties: any, path = ""): string[] => {
  let keys: string[] = [];
  Object.entries(properties || {}).forEach(([key, prop]: [string, any]) => {
    if (!prop) return;
    const fieldName = path ? `${path}.${key}` : key;
    if (prop.type === "object") {
      keys.push(fieldName);
      keys = [...keys, ...getAllKeys(prop.properties, fieldName)];
    }
  });
  return keys;
};

const areStringArraysEqual = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const generateDefaults = (properties: any) => {
  if (!properties || typeof properties !== "object") return {};
  const defaults: any = {};
  Object.entries(properties).forEach(([key, prop]: [string, any]) => {
    if (!prop) return;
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
  onExpandedChange,
  onChange,
  workspaceId,
  updateWorkspace,
  onDeleteProperty,
}: {
  properties: any;
  path?: string;
  expandedKeys: string[];
  onExpandedChange: (keys: string[]) => void;
  onChange: (data: any) => void;
  workspaceId?: string;
  updateWorkspace?: (id: string, workspace: any) => void;
  onDeleteProperty?: (key: string) => void;
}) => {
  const { control, getValues } = useFormContext();
  const wsConnected = useConnectionStore((state) => state.wsConnected);
  if (!properties) return null;

  // Only show delete for top-level (no path)
  const isTopLevel = !path;
  const [propertiesState, setPropertiesState] = useState(properties);

  useEffect(() => {
    setPropertiesState(properties);
  }, [properties]);

  const handleDeleteTopLevel = (deleteKey: string) => {
    // The server removes this history entry and all following entries.
    const keys = Object.keys(propertiesState);
    const idx = keys.indexOf(deleteKey);
    if (idx === -1) return;
    if (wsConnected) {
      onDeleteProperty?.(deleteKey);
    }
    // Delete this step and all later steps, retaining only preceding steps.
    const keysToKeep = keys.slice(0, idx);
    const newProperties: any = {};
    keysToKeep.forEach(k => { newProperties[k] = propertiesState[k]; });
    setPropertiesState(newProperties);
    // Keep form values separate from their schemas. Previously this passed
    // `newProperties` (schemas) as the live config, replacing values such as
    // `{ open: { file: "..." } }` with the corresponding schema object.
    if (isTopLevel && typeof onChange === 'function') {
      const currentValues = getValues();
      const newValues: any = {};
      keysToKeep.forEach((key) => {
        if (currentValues[key] !== undefined) {
          newValues[key] = currentValues[key];
        }
      });
      onChange(newValues);
    }
    // Update Schema_Definition in global store (workspace)
    if (isTopLevel && typeof updateWorkspace === 'function' && workspaceId) {
      const state = useStore.getState();
      const ws = state.workspaces.find((w: any) => w.id === workspaceId);
      if (ws) {
        // If no properties left, delete the workspace
        if (Object.keys(newProperties).length === 0) {
          state.deleteWorkspace?.(workspaceId);
        } else {
          const newWs = { ...ws, inspector: { ...ws.inspector, properties: { ...newProperties } } };
          updateWorkspace(workspaceId, newWs);
        }
      }
    }
  };

  return (
    <div className="space-y-1">
      {Object.entries(propertiesState).map(([key, prop]: [string, any]) => {
        if (!prop) return null;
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
              onChange={onChange}
            />
          );
        }
        if (prop.type === "object") {
          return (
            <div key={fieldName} className="flex items-center w-full">
              <Accordion
                type="multiple"
                value={expandedKeys}
                onValueChange={onExpandedChange}
                className="w-full"
              >
                <AccordionItem value={fieldName} className="border-none">
                  <div className="flex flex-row items-center w-full">
                    <span className="flex flex-row items-center flex-1 min-w-0">
                      {prop.description ? (
                        <span className="text-[13px] font-medium text-zinc-400">{prop.description}</span>
                      ) : (
                        <span className="uppercase text-[12px] font-semibold">{key}</span>
                      )}
                      {prop.hint && (
                        <span className="ml-1 align-middle">
                          <InfoTooltip description={prop.hint} />
                        </span>
                      )}
                    </span>
                    {isTopLevel && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteTopLevel(key)}
                        className="h-6 w-6 p-0 ml-1 hover:text-red-500"
                        title="Delete this and all following entries"
                      >
                        <Trash2 size={14} />
                      </Button>
                    )}
                    <AccordionTrigger className="py-2 hover:no-underline text-[11px] font-bold uppercase tracking-tight text-zinc-500 hover:text-primary transition-colors flex flex-row items-center gap-1 ml-1" />
                  </div>
                  <AccordionContent className="pl-3 border-l ml-1 space-y-3 pb-2 border-primary/10">
                    <RecursiveTreeFields
                      properties={prop.properties || {}}
                      path={fieldName}
                      expandedKeys={expandedKeys}
                      onExpandedChange={onExpandedChange}
                      onChange={onChange}
                      workspaceId={workspaceId}
                      updateWorkspace={updateWorkspace}
                      onDeleteProperty={onDeleteProperty}
                    />
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          );
        }
        // Multiselect array (dropdown with checkboxes)
        if (prop.type === "array" && prop.format === "multiselect") {
          let options = prop.enum || (prop.items && prop.items.enum) || [];
          // Fallback: if no enum, use default values as options
          if ((!options || options.length === 0) && Array.isArray(prop.default) && prop.default.length > 0) {
            options = prop.default;
          }
            // Render multiselect as dropdown or checkbox based on prop.render
            if (prop.render && prop.render === "checkbox") {
              // Support orientation: 'vertical' (default) or 'horizontal'
              const orientation = prop.orientation === "horizontal" ? "horizontal" : "vertical";
              return (
                <FormField
                  key={fieldName}
                  control={control}
                  name={fieldName}
                  render={({ field }) => (
                    <FormItem className="mb-2">
                      <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{key}</FormLabel>
                      <FormControl>
                        <div className={orientation === "horizontal" ? "flex flex-row items-center gap-4" : "flex flex-col gap-2"}>
                          {prop.labelBefore && (
                            <div className={orientation === "horizontal" ? "mr-2 text-xs text-muted-foreground font-medium" : "mb-1 text-xs text-muted-foreground font-medium"}>{prop.labelBefore}</div>
                          )}
                          <div className={orientation === "horizontal" ? "flex flex-row gap-4" : "flex flex-col gap-2"}>
                            {options.map((option: string, idx: number) => {
                              const elementDescription = Array.isArray(prop.enumDescriptions) ? prop.enumDescriptions[idx] : undefined;
                              const labelText = elementDescription || option;
                              return (
                                <label key={option} className="flex items-center gap-2 text-xs text-left">
                                  <input
                                    type="checkbox"
                                    value={option}
                                    checked={Array.isArray(field.value) && field.value.includes(option)}
                                    onChange={e => {
                                      let newValue = Array.isArray(field.value) ? [...field.value] : [];
                                      if (e.target.checked) {
                                        if (!newValue.includes(option)) newValue.push(option);
                                      } else {
                                        newValue = newValue.filter((v) => v !== option);
                                      }
                                      field.onChange(newValue);
                                    }}
                                  />
                                  <span>{labelText}</span>
                                </label>
                              );
                            })}
                          </div>
                          {prop.labelAfter && (
                            <div className={orientation === "horizontal" ? "ml-2 text-xs text-muted-foreground font-medium" : "mt-1 text-xs text-muted-foreground font-medium"}>{prop.labelAfter}</div>
                          )}
                        </div>
                      </FormControl>
                    </FormItem>
                  )}
                />
              );
            } 
            // Default: dropdown multiselect
            return (
              <FormField
                key={fieldName}
                control={control}
                name={fieldName}
                render={({ field }) => (
                  <FormItem className="mb-2">
                    <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{key}</FormLabel>
                    <FormControl>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" className="w-full justify-between" type="button">
                            <span className="truncate text-xs">
                              {Array.isArray(field.value) && field.value.length > 0
                                ? (field.value.length > 2
                                    ? `${field.value.length} selected`
                                    : field.value.join(", "))
                                : "Select..."}
                            </span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-56 p-1">
                          <div className="flex gap-2 mb-2 px-2">
                            <Button size="xs" variant="ghost" className="text-xs px-2 py-1" type="button"
                              onClick={() => field.onChange([...options])}
                            >Select All</Button>
                            <Button size="xs" variant="ghost" className="text-xs px-2 py-1" type="button"
                              onClick={() => field.onChange([])}
                            >Unselect All</Button>
                          </div>
                          {(() => {
                            const selected = (Array.isArray(field.value) ? field.value : []).filter((v) => options.includes(v));
                            const unselected = options.filter((opt: string) => !(Array.isArray(field.value) && field.value.includes(opt)));
                            return (
                              <>
                                {selected.map((option) => (
                                  <DropdownMenuCheckboxItem
                                    key={option}
                                    checked={true}
                                    onCheckedChange={(checked) => {
                                      let newValue = Array.isArray(field.value) ? [...field.value] : [];
                                      if (checked) {
                                        newValue = newValue.filter((v) => v !== option);
                                        newValue = [...newValue, option];
                                      } else {
                                        newValue = newValue.filter((v) => v !== option);
                                      }
                                      field.onChange(newValue);
                                    }}
                                    onSelect={e => e.preventDefault()}
                                    className="text-xs"
                                  >
                                    {option}
                                  </DropdownMenuCheckboxItem>
                                ))}
                                {selected.length > 0 && unselected.length > 0 && (
                                  <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
                                )}
                                {unselected.map((option: string) => (
                                  <DropdownMenuCheckboxItem
                                    key={option}
                                    checked={false}
                                    onCheckedChange={(checked) => {
                                      let newValue = Array.isArray(field.value) ? [...field.value] : [];
                                      if (checked) {
                                        newValue = newValue.filter((v) => v !== option);
                                        newValue = [...newValue, option];
                                      } else {
                                        newValue = newValue.filter((v) => v !== option);
                                      }
                                      field.onChange(newValue);
                                    }}
                                    onSelect={e => e.preventDefault()}
                                    className="text-xs"
                                  >
                                    {option}
                                  </DropdownMenuCheckboxItem>
                                ))}
                              </>
                            );
                          })()}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </FormControl>
                  </FormItem>
                )}
              />
            );
          return (
            <FormField
              key={fieldName}
              control={control}
              name={fieldName}
              render={({ field }) => (
                <FormItem className="mb-2">
                  <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{key}</FormLabel>
                  <FormControl>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" className="w-full justify-between" type="button">
                          <span className="truncate text-xs">
                            {Array.isArray(field.value) && field.value.length > 0
                              ? (field.value.length > 2
                                  ? `${field.value.length} selected`
                                  : field.value.join(", "))
                              : "Select..."}
                          </span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent className="w-56 p-1">
                        <div className="flex gap-2 mb-2 px-2">
                          <Button size="xs" variant="ghost" className="text-xs px-2 py-1" type="button"
                            onClick={() => field.onChange([...options])}
                          >Select All</Button>
                          <Button size="xs" variant="ghost" className="text-xs px-2 py-1" type="button"
                            onClick={() => field.onChange([])}
                          >Unselect All</Button>
                        </div>
                        {(() => {
                          const selected = (Array.isArray(field.value) ? field.value : []).filter((v) => options.includes(v));
                          const unselected = options.filter((opt: string) => !(Array.isArray(field.value) && field.value.includes(opt)));
                          return (
                            <>
                              {selected.map((option) => (
                                <DropdownMenuCheckboxItem
                                  key={option}
                                  checked={true}
                                  onCheckedChange={(checked) => {
                                    let newValue = Array.isArray(field.value) ? [...field.value] : [];
                                    if (checked) {
                                      newValue = newValue.filter((v) => v !== option);
                                      newValue = [...newValue, option];
                                    } else {
                                      newValue = newValue.filter((v) => v !== option);
                                    }
                                    field.onChange(newValue);
                                  }}
                                  onSelect={e => e.preventDefault()}
                                  className="text-xs"
                                >
                                  {option}
                                </DropdownMenuCheckboxItem>
                              ))}
                              {selected.length > 0 && unselected.length > 0 && (
                                <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
                              )}
                              {unselected.map((option: string) => (
                                <DropdownMenuCheckboxItem
                                  key={option}
                                  checked={false}
                                  onCheckedChange={(checked) => {
                                    let newValue = Array.isArray(field.value) ? [...field.value] : [];
                                    if (checked) {
                                      newValue = newValue.filter((v) => v !== option);
                                      newValue = [...newValue, option];
                                    } else {
                                      newValue = newValue.filter((v) => v !== option);
                                    }
                                    field.onChange(newValue);
                                  }}
                                  onSelect={e => e.preventDefault()}
                                  className="text-xs"
                                >
                                  {option}
                                </DropdownMenuCheckboxItem>
                              ))}
                            </>
                          );
                        })()}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </FormControl>
                </FormItem>
              )}
            />
          );
        }
        // Unified select/radio rendering
        if (prop.format === "select" && (prop.enum || prop.items?.enum)) {
          if (prop.render === "radio") {
            const options = prop.enum || prop.items?.enum || [];
            const orientation = prop.orientation === "horizontal" ? "horizontal" : "vertical";
            const textPosition = prop.textPosition || "right";
            return (
              <FormField
                key={fieldName}
                control={control}
                name={fieldName}
                render={({ field }) => (
                  <FormItem className="mb-2">
                      {prop.description ? (
                        <FormLabel className="text-[13px] font-medium text-zinc-400">{prop.description}</FormLabel>
                      ) : (
                        <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{key}</FormLabel>
                      )}
                    <FormControl>
                      <div className={orientation === "horizontal" ? "flex flex-row items-center gap-4" : "flex flex-col gap-1"}>
                        {prop.labelBefore && (
                          <div className={orientation === "horizontal" ? "mr-2 text-xs text-muted-foreground font-medium" : "mb-1 text-xs text-muted-foreground font-medium"}>{prop.labelBefore}</div>
                        )}
                        <div className={orientation === "horizontal" ? "flex flex-row gap-4" : "flex flex-col gap-1"}>
                          {options.map((v: string, idx: number) => {
                            const elementDescription = Array.isArray(prop.enumDescriptions) ? prop.enumDescriptions[idx] : undefined;
                            const labelText = elementDescription || v;
                            let labelContent;
                            switch (textPosition) {
                              case "left":
                                labelContent = <><span>{labelText}</span><input type="radio" name={fieldName} value={v} checked={field.value === v} onChange={() => field.onChange(v)} /></>;
                                break;
                              case "top":
                                labelContent = <><span className="block">{labelText}</span><input type="radio" name={fieldName} value={v} checked={field.value === v} onChange={() => field.onChange(v)} /></>;
                                break;
                              case "bottom":
                                labelContent = <><input type="radio" name={fieldName} value={v} checked={field.value === v} onChange={() => field.onChange(v)} /><span className="block">{labelText}</span></>;
                                break;
                              case "hidden":
                                labelContent = <><input type="radio" name={fieldName} value={v} checked={field.value === v} onChange={() => field.onChange(v)} /></>;
                                break;
                              case "right":
                              default:
                                labelContent = <><input type="radio" name={fieldName} value={v} checked={field.value === v} onChange={() => field.onChange(v)} /><span>{labelText}</span></>;
                            }
                            return (
                              <label key={v} className={`flex items-center gap-2 text-xs ${["top","bottom"].includes(textPosition) ? "flex-col" : "flex-row"}`}>
                                {labelContent}
                              </label>
                            );
                          })}
                        </div>
                        {prop.labelAfter && (
                          <div className={orientation === "horizontal" ? "ml-2 text-xs text-muted-foreground font-medium" : "mt-1 text-xs text-muted-foreground font-medium"}>{prop.labelAfter}</div>
                        )}
                      </div>
                    </FormControl>
                  </FormItem>
                )}
              />
            );
          } else {
            return (
              <FormField
                key={fieldName}
                control={control}
                name={fieldName}
                render={({ field }) => (
                  <FormItem className="mb-2">
                    <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">{key}</FormLabel>
                    <FormControl>
                      <Select onValueChange={field.onChange} value={field.value ?? ""}>
                        <SelectTrigger className="h-7 text-[10px] px-2 bg-muted/30 border-none rounded-sm shadow-none"><SelectValue placeholder="..." /></SelectTrigger>
                        <SelectContent>{(prop.enum || prop.items?.enum || []).map((v: string) => <SelectItem key={v} value={v} className="text-[10px] uppercase">{v}</SelectItem>)}</SelectContent>
                      </Select>
                    </FormControl>
                  </FormItem>
                )}
              />
            );
          }
        }
        // Default rendering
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

const cleanLevelsArray = (levels: any[]): any[] => {
  if (!Array.isArray(levels)) return levels;
  return levels
    .map((arr) =>
      Array.isArray(arr)
        ? arr.filter((v) => v !== undefined && v !== null)
        : arr
    )
    .filter((arr) => Array.isArray(arr) ? arr.length > 0 : !!arr);
};

const ArrayOfArraysField = ({ fieldName, label, maxElements, onChange }: any) => {
  const { control, watch, setValue, getValues, trigger } = useFormContext();
  const arrayValue = watch(fieldName) || [];

  // Helper to remove all keys with a dot (flattened keys) from the form state
  const removeDotKeys = (obj: any) => {
    if (typeof obj !== 'object' || obj === null) return obj;
    return Object.fromEntries(Object.entries(obj).filter(([k]) => !k.includes('.')).map(([k, v]) => [k, v]));
  };

  const addLevel = () => {
    let newArray = [...arrayValue, [0]];
    newArray = cleanLevelsArray(newArray);
    setValue(fieldName, newArray, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
    trigger(fieldName);
    let values = getValues();
    values[fieldName] = newArray;
    values = removeDotKeys(values);
    onChange(values);
  };

  const removeLevel = (levelIndex: number) => {
    let newArray = arrayValue.filter((_: any, i: number) => i !== levelIndex);
    newArray = cleanLevelsArray(newArray);
    setValue(fieldName, newArray, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
    let values = getValues();
    values[fieldName] = newArray;
    values = removeDotKeys(values);
    onChange(values);
  };

  const addItemToLevel = (levelIndex: number) => {
    // Deep clone the array to avoid mutation/merging
    let newArray = arrayValue.map((arr: any) => Array.isArray(arr) ? [...arr] : []);
    if (!Array.isArray(newArray[levelIndex])) newArray[levelIndex] = [];
    if (newArray[levelIndex].length < (maxElements || 10)) {
      newArray[levelIndex].push(0);
      newArray = cleanLevelsArray(newArray);
      setValue(fieldName, newArray, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
      let values = getValues();
      values[fieldName] = newArray;
      values = removeDotKeys(values);
      onChange(values);
    }
  };

  const removeItemFromLevel = (levelIndex: number, itemIndex: number) => {
    let newArray = [...arrayValue];
    newArray[levelIndex].splice(itemIndex, 1);
    newArray = cleanLevelsArray(newArray);
    setValue(fieldName, newArray, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
    let values = getValues();
    values[fieldName] = newArray;
    values = removeDotKeys(values);
    onChange(values);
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
        {Array.isArray(arrayValue) && arrayValue.length > 0 ? (
          arrayValue.map((level: any, levelIndex: number) => (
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
          ))
        ) : (
          <div className="text-xs text-muted-foreground italic px-2 py-1">No levels defined in current state.</div>
        )}
      </div>
    </div>
  );
};

export function SidebarForm({ schema, onChange, initialValues, onExport, onRun, onConnectWs, workspaceId, onDeleteProperty }: any) {
  // Use Zustand hook to get updateWorkspace
  const updateWorkspace = useStore((state: any) => state.updateWorkspace);
  const wsConnected = useConnectionStore((state) => state.wsConnected);

  // Order properties according to inspector.history (if present) then append any missing keys
  const orderedProperties = useMemo(() => {
    const props = schema?.inspector?.properties || {};
    const history = Array.isArray(schema?.inspector?.history) ? schema!.inspector.history : [];
    const orderedKeys: string[] = [];
    history.forEach((k: string) => { if (k in props) orderedKeys.push(k); });
    Object.keys(props).forEach(k => { if (!orderedKeys.includes(k)) orderedKeys.push(k); });
    const out: any = {};
    orderedKeys.forEach(k => { out[k] = props[k]; });
    return out;
  }, [schema]);

  const schemaDefaults = useMemo(() => generateDefaults(orderedProperties || {}), [orderedProperties]);
  const allAccordionKeys = useMemo(() => getAllKeys(orderedProperties || {}), [orderedProperties]);

  // 1. Initialize with all keys to start EXPANDED
  const [expandedKeys, setExpandedKeys] = useState<string[]>(allAccordionKeys);
  const lastAccordionKeysRef = useRef<string[]>(allAccordionKeys);

  // Track pending run when connecting
  const pendingRunSchemaIdRef = useRef<string | null>(null);

  const handleRunClick = useCallback((schemaId: string) => {
      // ...existing code...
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

  // --- Deep compare helper for levels array ---
  function levelsDeepEqual(a: any, b: any): boolean {
    if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (Array.isArray(a[i]) && Array.isArray(b[i])) {
        if (a[i].length !== b[i].length) return false;
      } else if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }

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

  // --- Track previous levels for deep comparison ---
  const prevLevelsRef = useRef<any>(null);

  useEffect(() => {
    // Only check for 'levels' if present in currentApplied
    const newLevels = currentApplied?.levels;
    const prevLevels = prevLevelsRef.current;
    if (!levelsDeepEqual(prevLevels, newLevels)) {
      form.reset(currentApplied);
    }
    prevLevelsRef.current = newLevels;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentApplied, form]);

  // Keep all sections expanded when the actual schema keys change.
  useEffect(() => {
    if (areStringArraysEqual(lastAccordionKeysRef.current, allAccordionKeys)) return;

    lastAccordionKeysRef.current = allAccordionKeys;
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
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit((d) => {
        // Recursively convert all properties defined as type 'number' from string to number
        function convertNumbers(schemaProps: any, data: any) {
          if (!schemaProps || typeof data !== 'object' || data === null) return;
          Object.entries(schemaProps).forEach(([key, prop]: [string, any]) => {
            if (prop.type === 'object' && data[key] && typeof data[key] === 'object') {
              convertNumbers(prop.properties, data[key]);
            } else if (prop.type === 'array' && Array.isArray(data[key])) {
              // Optionally handle arrays of numbers
              if (prop.items && prop.items.type === 'number') {
                data[key] = data[key].map((v: any) => typeof v === 'string' ? Number(v) : v);
              }
            } else if (prop.type === 'number' && data[key] !== undefined && typeof data[key] === 'string') {
              const parsed = Number(data[key]);
              if (!isNaN(parsed)) data[key] = parsed;
            }
          });
        }
        convertNumbers(schema?.inspector?.properties, d);
        onChange(d);
        form.reset(d);
      })} className="space-y-4">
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
          properties={orderedProperties}
          expandedKeys={expandedKeys}
          onExpandedChange={setExpandedKeys}
          onChange={onChange}
          workspaceId={workspaceId}
          updateWorkspace={updateWorkspace}
          onDeleteProperty={onDeleteProperty}
        />

        <div className="flex flex-col gap-2 pt-4">
          <Button type="button" variant="ghost" size="sm" onClick={() => form.reset(schemaDefaults)} className="w-full h-8 rounded-full text-[9px] uppercase font-bold text-muted-foreground hover:text-primary">
            <RotateCcw size={10} className="mr-2" /> Reset Defaults
          </Button>
          <Button type="submit" size="sm" disabled={!isDirty} className="w-full h-8 rounded-full text-[10px] uppercase font-black shadow-lg disabled:opacity-30">
            <Check size={12} className="mr-2" /> Apply
          </Button>
          {onRun && (
            <>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => handleRunClick(schema.id)}
                disabled={isDirty}
                className={`w-full h-8 rounded-full text-[10px] uppercase font-black text-white ${wsConnected ? 'bg-green-600 hover:bg-green-700' : 'bg-amber-600 hover:bg-amber-700'}`}
              >
                <Play size={11} className="mr-2" /> {wsConnected ? 'Run' : 'Connect & Run'}
              </Button>
              {isDirty && (
                <div className="text-xs text-muted-foreground mt-1">Apply changes to enable Run.</div>
              )}
            </>
          )}
          {onExport && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onExport(schema.id)} className="w-full h-8 rounded-full text-[9px] uppercase font-bold border-primary/20 hover:bg-primary/5">
              <DownloadCloud size={11} className="mr-2" /> Export Workspace
            </Button>
          )}
        </div>
      </form>
    </FormProvider>
  );
}
