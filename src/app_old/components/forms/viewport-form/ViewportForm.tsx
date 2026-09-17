import { useMemo } from "react";
import { Check, RotateCcw } from "lucide-react";
import { useForm, useFormContext } from "react-hook-form";
import { FormProvider, FormControl, FormField, FormItem, FormLabel } from "@/app_old/components/ui/form";
import { Input } from "@/app_old/components/ui/input";
import { Slider } from "@/app_old/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app_old/components/ui/select";
import { Switch } from "@/app_old/components/ui/switch";
import { Button } from "@/app_old/components/ui/button";
import { generateDefaults } from "@/app_old/lib/schemaDefaults";
import type { FormProperties, QuestionnaireSchema } from "@/app_old/types/forms";

const convertNumbers = (schemaProps: any, data: any) => {
  if (!schemaProps || typeof data !== "object" || data === null) return;

  Object.entries(schemaProps).forEach(([key, prop]: [string, any]) => {
    if (prop.type === "object" && data[key] && typeof data[key] === "object") {
      convertNumbers(prop.properties, data[key]);
      return;
    }

    if (prop.type === "array" && Array.isArray(data[key]) && prop.items?.type === "number") {
      data[key] = data[key].map((value: any) => typeof value === "string" ? Number(value) : value);
      return;
    }

    if ((prop.type === "number" || prop.type === "integer") && typeof data[key] === "string") {
      const parsed = Number(data[key]);
      if (!Number.isNaN(parsed)) data[key] = parsed;
    }
  });
};

const optionLabel = (prop: any, option: string, index: number) => (
  Array.isArray(prop.enumDescriptions) ? prop.enumDescriptions[index] || option : option
);

const hasValues = (values: any) => (
  values && typeof values === "object" && Object.keys(values).length > 0
);

function RadioField({ fieldName, label, prop }: { fieldName: string; label: string; prop: any }) {
  const { control, setValue } = useFormContext();
  const options = prop.enum || prop.items?.enum || [];
  const orientation = prop.orientation === "horizontal" ? "horizontal" : "vertical";
  const textPosition = prop.textPosition || "right";

  return (
    <FormField
      control={control}
      name={fieldName}
      render={({ field }) => (
        <FormItem className="space-y-2">
          <FormLabel className="text-[11px] font-semibold text-zinc-400 uppercase tracking-tighter">
            {prop.description || label}
          </FormLabel>
          <FormControl>
            <div className={orientation === "horizontal" ? "flex flex-wrap items-start gap-4" : "flex flex-col gap-2"}>
              {prop.labelBefore && (
                <span className="text-xs text-muted-foreground font-medium">{prop.labelBefore}</span>
              )}
              {options.map((option: string, index: number) => {
                const labelText = optionLabel(prop, option, index);
                const input = (
                  <input
                    type="radio"
                    name={fieldName}
                    value={option}
                    checked={String(field.value ?? "") === String(option)}
                    onChange={() => setValue(fieldName, option, { shouldDirty: true, shouldTouch: true })}
                  />
                );
                const text = textPosition !== "hidden" && <span>{labelText}</span>;

                return (
                  <label
                    key={option}
                    className={`flex gap-2 text-xs ${["top", "bottom"].includes(textPosition) ? "flex-col items-center" : "flex-row items-center"}`}
                  >
                    {textPosition === "left" || textPosition === "top" ? text : input}
                    {textPosition === "left" || textPosition === "top" ? input : text}
                  </label>
                );
              })}
              {prop.labelAfter && (
                <span className="text-xs text-muted-foreground font-medium">{prop.labelAfter}</span>
              )}
            </div>
          </FormControl>
        </FormItem>
      )}
    />
  );
}

function MultiselectField({ fieldName, label, prop }: { fieldName: string; label: string; prop: any }) {
  const { control, setValue } = useFormContext();
  const options = prop.enum || prop.items?.enum || prop.default || [];
  const orientation = prop.orientation === "horizontal" ? "horizontal" : "vertical";

  return (
    <FormField
      control={control}
      name={fieldName}
      render={({ field }) => (
        <FormItem className="space-y-2">
          <FormLabel className="text-[11px] font-semibold text-zinc-400 uppercase tracking-tighter">
            {prop.description || label}
          </FormLabel>
          <FormControl>
            <div className={orientation === "horizontal" ? "flex flex-wrap gap-4" : "flex flex-col gap-2"}>
              {options.map((option: string, index: number) => {
                const selected = Array.isArray(field.value) ? field.value : [];
                return (
                  <label key={option} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      value={option}
                      checked={selected.includes(option)}
                      onChange={(event) => {
                        if (event.target.checked) {
                          setValue(fieldName, [...selected, option], { shouldDirty: true, shouldTouch: true });
                        } else {
                          setValue(fieldName, selected.filter((value: string) => value !== option), { shouldDirty: true, shouldTouch: true });
                        }
                      }}
                    />
                    <span>{optionLabel(prop, option, index)}</span>
                  </label>
                );
              })}
            </div>
          </FormControl>
        </FormItem>
      )}
    />
  );
}

function ViewportFormFields({ properties, path = "" }: { properties: any; path?: string }) {
  const { control, setValue } = useFormContext();

  if (!properties) return null;

  return (
    <div className="space-y-5">
      {Object.entries(properties).map(([key, prop]: [string, any]) => {
        if (!prop) return null;

        const fieldName = path ? `${path}.${key}` : key;
        const label = prop.description || key;

        if (prop.type === "object") {
          return (
            <section key={fieldName} className="space-y-4 border-b border-border/50 pb-5 last:border-b-0">
              <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/70">
                {label}
              </h3>
              <div className="pl-3 border-l border-primary/10">
                <ViewportFormFields properties={prop.properties || {}} path={fieldName} />
              </div>
            </section>
          );
        }

        if (prop.type === "array" && prop.format === "multiselect") {
          return <MultiselectField key={fieldName} fieldName={fieldName} label={key} prop={prop} />;
        }

        if (prop.render === "radio") {
          return <RadioField key={fieldName} fieldName={fieldName} label={key} prop={prop} />;
        }

        if (prop.enum?.length > 0 || prop.format === "select") {
          const options = prop.enum || prop.items?.enum || [];
          return (
            <FormField
              key={fieldName}
              control={control}
              name={fieldName}
              render={({ field }) => (
                <FormItem className="space-y-2">
                  <FormLabel className="text-[11px] font-semibold text-zinc-400 uppercase tracking-tighter">
                    {label}
                  </FormLabel>
                  <FormControl>
                    <Select
                      onValueChange={(value) => setValue(fieldName, value, { shouldDirty: true, shouldTouch: true })}
                      value={field.value ?? ""}
                    >
                      <SelectTrigger className="h-8 text-xs bg-muted/30 border-border/50">
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        {options.map((option: string, index: number) => (
                          <SelectItem key={option} value={option} className="text-xs">
                            {optionLabel(prop, option, index)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormControl>
                </FormItem>
              )}
            />
          );
        }

        return (
          <FormField
            key={fieldName}
            control={control}
            name={fieldName}
            render={({ field }) => (
              <FormItem className="space-y-2">
                <div className={prop.type === "boolean" ? "flex items-center justify-between gap-4" : "space-y-2"}>
                  <FormLabel className="text-[11px] font-semibold text-zinc-400 uppercase tracking-tighter">
                    {label}
                  </FormLabel>
                  <FormControl>
                    {prop.type === "boolean" ? (
                      <Switch
                        checked={Boolean(field.value)}
                        onCheckedChange={(value) => setValue(fieldName, value, { shouldDirty: true, shouldTouch: true })}
                      />
                    ) : prop.format === "slider" ? (
                      <Slider
                        className="py-2"
                        min={prop.min ?? 0}
                        max={prop.max ?? 100}
                        value={[field.value ?? 0]}
                        onValueChange={(value) => setValue(fieldName, value[0], { shouldDirty: true, shouldTouch: true })}
                      />
                    ) : (
                      <Input
                        value={field.value ?? ""}
                        onChange={(event) => setValue(fieldName, event.target.value, { shouldDirty: true, shouldTouch: true })}
                        onBlur={field.onBlur}
                        name={field.name}
                        ref={field.ref}
                        type={prop.type === "number" || prop.type === "integer" ? "number" : "text"}
                        className="h-8 text-xs bg-muted/30 border-border/50"
                      />
                    )}
                  </FormControl>
                </div>
              </FormItem>
            )}
          />
        );
      })}
    </div>
  );
}

interface ViewportFormProps {
  schema: QuestionnaireSchema;
  initialValues?: FormProperties;
  isConnected: boolean;
  onApply?: (values: FormProperties) => void;
}

export function ViewportForm({
  schema,
  initialValues,
  isConnected,
  onApply,
}: ViewportFormProps) {
  const properties = schema?.properties || {};
  const defaultValues = useMemo(() => generateDefaults(properties), [properties]);
  const currentApplied = hasValues(initialValues)
    ? initialValues
    : defaultValues;
  const form = useForm({ defaultValues: currentApplied });
  const { isDirty } = form.formState;

  return (
    <FormProvider {...form}>
      <form
        className="space-y-6"
        onSubmit={form.handleSubmit((data) => {
          convertNumbers(properties, data);
          console.log("Viewport form applied:", data);
          onApply?.(data);
          form.reset(data);
        })}
      >
        <ViewportFormFields properties={properties} />

        <div className="flex flex-col gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => form.reset(defaultValues || {}, { keepDefaultValues: true })}
            className="w-full h-8 rounded-full text-[9px] uppercase font-bold text-muted-foreground hover:text-primary"
          >
            <RotateCcw size={10} className="mr-2" /> Reset Defaults
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={!isDirty || !isConnected}
            className="w-full h-8 rounded-full text-[10px] uppercase font-black shadow-lg disabled:opacity-30"
          >
            <Check size={12} className="mr-2" /> Apply
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}
