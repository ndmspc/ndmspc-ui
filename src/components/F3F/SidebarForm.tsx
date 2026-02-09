import React, { useMemo, useState } from "react";
import { useForm, useFormContext } from "react-hook-form";
import { Check, RotateCcw, DownloadCloud, ChevronsUpDown, ChevronsDownUp } from "lucide-react";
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
    if (prop.type === "object") defaults[key] = generateDefaults(prop.properties || {});
    else {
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

export function SidebarForm({ schema, onChange, initialValues, onExport }: any) {
  const schemaDefaults = useMemo(() => generateDefaults(schema?.properties || {}), [schema]);
  const allAccordionKeys = useMemo(() => getAllKeys(schema?.properties || {}), [schema]);

  // 1. Initialize with all keys to start EXPANDED
  const [expandedKeys, setExpandedKeys] = useState<string[]>(allAccordionKeys);

  const currentApplied = useMemo(() => initialValues || schemaDefaults, [initialValues, schemaDefaults]);
  const form = useForm({ defaultValues: currentApplied, values: currentApplied });
  const { isDirty } = form.formState;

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

