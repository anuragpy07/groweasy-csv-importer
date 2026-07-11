import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { UploadStep } from '@/hooks/use-csv-upload';

const STEPS: Array<{ key: UploadStep | 'idle'; label: string }> = [
  { key: 'idle', label: 'Upload' },
  { key: 'previewing', label: 'Preview' },
  { key: 'processing', label: 'AI Import' },
  { key: 'completed', label: 'Results' },
];

function stepIndex(step: UploadStep): number {
  if (step === 'idle') return 0;
  if (step === 'previewing') return 1;
  if (step === 'processing') return 2;
  // "completed" and "error" both render the final step as active/attention.
  return 3;
}

export function Stepper({ step }: { step: UploadStep }) {
  const activeIndex = stepIndex(step);
  const isError = step === 'error';

  return (
    <ol className="flex w-full items-center gap-2 sm:gap-4" aria-label="Import progress">
      {STEPS.map((item, index) => {
        const isComplete = index < activeIndex || step === 'completed';
        const isCurrent = index === activeIndex && step !== 'completed';

        return (
          <li key={item.key} className="flex flex-1 items-center gap-2 sm:gap-3">
            <div
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors',
                isComplete && 'border-primary bg-primary text-primary-foreground',
                isCurrent && !isError && 'border-primary text-primary',
                isCurrent && isError && 'border-destructive text-destructive',
                !isComplete && !isCurrent && 'border-border text-muted-foreground',
              )}
              aria-current={isCurrent ? 'step' : undefined}
            >
              {isComplete ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </div>
            <span
              className={cn(
                'hidden text-sm font-medium sm:inline',
                (isComplete || isCurrent) && !isError && 'text-foreground',
                isCurrent && isError && 'text-destructive',
                !isComplete && !isCurrent && 'text-muted-foreground',
              )}
            >
              {item.label}
            </span>
            {index < STEPS.length - 1 && <div className={cn('h-px flex-1', isComplete ? 'bg-primary' : 'bg-border')} />}
          </li>
        );
      })}
    </ol>
  );
}
