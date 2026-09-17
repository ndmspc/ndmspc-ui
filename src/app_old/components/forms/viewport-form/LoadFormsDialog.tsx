import { useEffect, useState } from "react";
import { Button } from "@/app_old/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/app_old/components/ui/dialog";
import { Input } from "@/app_old/components/ui/input";
import { Label } from "@/app_old/components/ui/label";

interface LoadFormsDialogProps {
  open: boolean;
  initialLocation?: string;
  onOpenChange: (open: boolean) => void;
  onLoad: (location: string) => Promise<void>;
}

export function LoadFormsDialog({
  open,
  initialLocation,
  onOpenChange,
  onLoad,
}: LoadFormsDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [formsLocation, setFormsLocation] = useState("");

  useEffect(() => {
    if (open) {
      setFormsLocation(initialLocation || "");
    } else {
      setError(null);
    }
  }, [initialLocation, open]);

  const handleLoadForms = async () => {
    setError(null);
    setIsLoading(true);

    try {
      await onLoad(formsLocation.trim());
      onOpenChange(false);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Loading failed."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[350px] min-h-[240px] gap-3 p-3">
        <DialogHeader className="items-start text-left">
          <DialogTitle>Load forms</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          Enter a location and load available form definitions.
        </DialogDescription>

        <div className="flex min-h-[100px] flex-col justify-between">
            <div className="space-y-2">
                <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Forms location
                </Label>
                <Input
                    value={formsLocation}
                    onChange={(event) => setFormsLocation(event.target.value)}
                    placeholder="/path/to/forms"
                    className="h-8 bg-muted/30 text-xs"
                />
                {error && (
                  <p className="text-[10px] font-medium text-destructive">
                    {error}
                  </p>
                )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpenChange(false)}
                    className="h-8 rounded-full px-4 text-[10px] uppercase font-bold text-muted-foreground hover:text-primary"
                >
                    Cancel
                </Button>
                <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={!formsLocation.trim() || isLoading}
                    onClick={handleLoadForms}
                    className="h-8 rounded-full px-4 text-[10px] uppercase font-black disabled:opacity-40"
                >
                    {isLoading ? "Loading..." : "Load"}
                </Button>
            </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
