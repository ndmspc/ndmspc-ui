import React from "react";
import { useForm, useFormContext } from "react-hook-form";
// Relative imports to fix your Vite error
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "../ui/form";
import { Input } from "../ui/input";
import { Slider } from "../ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Button } from "../ui/button";
import { InfoTooltip } from "../ui/info-tooltip";

const RecursiveFields = ({ properties, path = "" }: { properties: any; path?: string }) => {
  const { control } = useFormContext();

  // Debug: log each property to inspect format/enum
  // Log during render to ensure output
  // eslint-disable-next-line no-console
  console.log("DynamicForm properties at path", path, properties);
  Object.entries(properties).forEach(([key, prop]: [string, any]) => {
    if (!(prop.type === "object" && prop.properties)) {
      // eslint-disable-next-line no-console
      console.log("DynamicForm field:", { path, key, format: prop.format, enum: prop.enum, prop });
    }
  });

  return (
    <div className="space-y-4">
      {Object.entries(properties).map(([key, prop]: [string, any]) => {
        const fieldName = path ? `${path}.${key}` : key;

        if (prop.type === "object" && prop.properties) {
          return (
            <Accordion type="single" collapsible key={fieldName} className="w-full">
              <AccordionItem value={fieldName} className="border-b-0">
                <AccordionTrigger className="py-2 hover:no-underline font-medium text-sm">
                  {key}
                </AccordionTrigger>
                <AccordionContent className="pl-4 border-l ml-1 pt-2 space-y-4">
                  <RecursiveFields properties={prop.properties} path={fieldName} />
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
              <FormItem className="space-y-1.5">
                <FormLabel className="text-xs font-semibold flex items-center gap-1">
                  {key}
                  {prop.description && (
                    <InfoTooltip description={prop.description} />
                  )}
                </FormLabel>
                <FormControl>
                  {prop.format === "slider" ? (
                    <Slider
                      min={prop.min ?? 0}
                      max={prop.max ?? 100}
                      step={prop.step ?? 1}
                      value={[field.value ?? prop.default ?? 0]}
                      onValueChange={(val) => field.onChange(val[0])}
                    />
                  ) : prop.format === "multiselect" && prop.type === "array" && (prop.enum || prop.items?.enum) ? (
                    <div className="flex flex-col gap-1">
                      {(prop.enum || prop.items?.enum || []).map((v: string) => (
                        <label key={v} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={Array.isArray(field.value) ? field.value.includes(v) : false}
                            onChange={e => {
                              let next: string[] = Array.isArray(field.value) ? [...field.value] : [];
                              if (e.target.checked) {
                                if (!next.includes(v)) next.push(v);
                              } else {
                                next = next.filter(val => val !== v);
                              }
                              field.onChange(next);
                            }}
                          />
                          {v}
                        </label>
                      ))}
                    </div>
                  ) : prop.format === "radio" && (prop.enum || prop.items?.enum) ? (
                    <div className="flex flex-col gap-1">
                      {(prop.enum || prop.items?.enum || []).map((v: string) => (
                        <label key={v} className="flex items-center gap-2 text-xs">
                          <input
                            type="radio"
                            name={fieldName}
                            value={v}
                            checked={field.value === v}
                            onChange={() => field.onChange(v)}
                          />
                          {v}
                        </label>
                      ))}
                    </div>
                  ) : prop.format === "select" && (prop.enum || prop.items?.enum) ? (
                    <Select onValueChange={field.onChange} value={field.value || prop.default}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        {(prop.enum || prop.items?.enum || []).map((v: string) => (
                          <SelectItem key={v} value={v}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input {...field} value={field.value ?? ""} type={prop.type === "number" ? "number" : "text"} />
                  )}
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        );
      })}
    </div>
  );
};

export function DynamicForm({ schema, onSubmit }: { schema: any; onSubmit: (data: any) => void }) {
  // Extract defaults from schema properties
  const defaultValues = React.useMemo(() => {
    const extractDefaults = (props: any) => {
      const defaults: any = {};
      Object.entries(props).forEach(([key, value]: [string, any]) => {
        if (value.type === "object" && value.properties) {
          defaults[key] = extractDefaults(value.properties);
        } else {
          defaults[key] = value.default ?? "";
        }
      });
      return defaults;
    };
    return extractDefaults(schema.properties);
  }, [schema]);

  const form = useForm({ defaultValues });

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <RecursiveFields properties={schema.properties} />
        <Button type="submit" className="w-full">Save Changes</Button>
      </form>
    </Form>
  );
}

