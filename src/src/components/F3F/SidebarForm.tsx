import React from "react";
import { useForm, useFormContext } from "react-hook-form";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { Form, FormControl, FormField, FormItem, FormLabel } from "../ui/form";
import { Input } from "../ui/input";
import { Slider } from "../ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

const RecursiveTreeFields = ({ properties, path = "" }: { properties: any; path?: string }) => {
  const { control } = useFormContext();

  return (
    <div className="space-y-1">
      {Object.entries(properties).map(([key, prop]: [string, any]) => {
        const fieldName = path ? `${path}.${key}` : key;

        if (prop.type === "object" && prop.properties) {
          return (
            <Accordion type="multiple" key={fieldName} className="w-full">
              <AccordionItem value={fieldName} className="border-none">
                <AccordionTrigger className="py-2 hover:no-underline text-[11px] font-bold uppercase tracking-tight text-zinc-500">
                  {key}
                </AccordionTrigger>
                <AccordionContent className="pl-3 border-l ml-1 space-y-3 pb-2">
                  <RecursiveTreeFields properties={prop.properties} path={fieldName} />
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
              <FormItem className="space-y-1 mb-2">
                <FormLabel className="text-[10px] font-medium text-zinc-400 uppercase">{key}</FormLabel>
                <FormControl>
                  {prop.format === "slider" ? (
                    <Slider
                      className="py-2"
                      min={prop.min} max={prop.max}
                      value={[field.value || 0]}
                      onValueChange={(val) => field.onChange(val[0])}
                    />
                  ) : prop.format === "select" ? (
                    <Select onValueChange={field.onChange} value={field.value}>
                      <SelectTrigger className="h-7 text-[10px] px-2 bg-zinc-50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {prop.enum?.map((v: string) => (
                          <SelectItem key={v} value={v} className="text-[10px]">{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input {...field} className="h-7 text-[10px] px-2 bg-zinc-50" />
                  )}
                </FormControl>
              </FormItem>
            )}
          />
        );
      })}
    </div>
  );
};

export function SidebarForm({ schema, onChange }: { schema: any; onChange: (data: any) => void }) {
  const form = useForm({ defaultValues: {} });

  // React 19: Watch form changes to update the JSON live
  React.useEffect(() => {
    const subscription = form.watch((value) => onChange(value));
    return () => subscription.unsubscribe();
  }, [form.watch, onChange]);

  return (
    <Form {...form}>
      <form className="px-4 pb-10">
        <RecursiveTreeFields properties={schema.properties} />
      </form>
    </Form>
  );
}
