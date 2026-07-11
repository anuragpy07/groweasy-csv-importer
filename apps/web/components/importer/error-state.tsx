import { AlertCircle, RotateCcw, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
  onReset: () => void;
}

export function ErrorState({ message, onRetry, onReset }: ErrorStateProps) {
  return (
    <div className="animate-slide-up space-y-5 rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertCircle className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Import failed</h2>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">{message}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="outline" onClick={onReset}>
          <Undo2 />
          Start over
        </Button>
        <Button onClick={onRetry}>
          <RotateCcw />
          Retry this file
        </Button>
      </div>
    </div>
  );
}
