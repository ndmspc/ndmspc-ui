import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/app_old/components/ui/button";
import type { QuestionnaireSchema } from "@/app_old/types/forms";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app_old/components/ui/select";

interface FormHeaderProps {
  selectedFormId: string;
  forms: QuestionnaireSchema[];
  source?: string;
  onSelectedFormChange: (id: string) => void;
  onChangeSourceClick: () => void;
  onRemoveQuestionnaire?: () => void;
}

export function FormHeader({
  selectedFormId,
  forms,
  source,
  onSelectedFormChange,
  onChangeSourceClick,
  onRemoveQuestionnaire,
}: FormHeaderProps) {
  const [isOpen, setIsOpen] = useState(false);
  const selectedForm = forms.find((form) => form.q_type === selectedFormId);

  return (
    <div className="mb-5 border-b border-border/60 pb-4">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-foreground">
            Questionnaire
          </p>
          {selectedForm && (
            <p className="mt-1 text-[10px] font-medium text-muted-foreground">
              {selectedForm.title}
            </p>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="mt-4 space-y-4">
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              Type
            </p>
            <Select value={selectedFormId} onValueChange={onSelectedFormChange}>
              <SelectTrigger className="h-8 w-full bg-muted/30 text-[10px] uppercase font-bold">
                <SelectValue placeholder="Select questionnaire" />
              </SelectTrigger>

              <SelectContent>
                {forms.map((form) => (
                  <SelectItem key={form.q_type} value={form.q_type} className="text-xs">
                    {form.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              Source
            </p>
            <p className="break-all rounded-md bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              {source || "No source selected"}
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onChangeSourceClick}
              className="h-8 rounded-full px-4 text-[10px] uppercase font-bold"
            >
              Change source
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRemoveQuestionnaire}
              className="h-8 rounded-full px-4 text-[10px] uppercase font-bold text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              Remove questionnaire
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
