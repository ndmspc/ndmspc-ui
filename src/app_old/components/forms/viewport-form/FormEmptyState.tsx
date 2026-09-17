import { Button } from "@/app_old/components/ui/button";

interface FormEmptyStateProps {
  isConnected: boolean;
  onLoadFormsClick: () => void;
}

export function FormEmptyState({ isConnected, onLoadFormsClick }: FormEmptyStateProps) {
    return (
        <div className="h-full flex flex-col items-center justify-center gap-6 p-6 text-center">
          <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            No form is available
          </p>
          <div className="flex flex-col items-center justify-center gap-2">
            {!isConnected && (
              <p className="text-[10px] font-medium text-muted-foreground text-center">
                Connect to a server to load forms.
              </p>
            )}
            <Button
                type="button"
                variant="default"
                size="sm"
                disabled={!isConnected}
                onClick={onLoadFormsClick}
                className="w-36 h-8 rounded-full text-[10px] uppercase font-black shadow-lg disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Load forms
            </Button>
          </div>
        </div>
    )
}
