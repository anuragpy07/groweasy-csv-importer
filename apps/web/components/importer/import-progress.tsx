'use client';

import { useEffect, useState } from 'react';
import { Loader2, XCircle } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import type { BatchProgress } from '@/hooks/use-csv-upload';

interface ImportProgressProps {
  progress: BatchProgress;
  onCancel: () => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

export function ImportProgress({ progress, onCancel }: ImportProgressProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const { totalBatches, completedBatches, extractedSoFar, skippedSoFar, statusLabel, startedAt } = progress;
  const percent = totalBatches > 0 ? Math.min(100, Math.round((completedBatches / totalBatches) * 100)) : 5;
  const elapsedMs = now - startedAt;
  const avgPerBatch = completedBatches > 0 ? elapsedMs / completedBatches : null;
  const remainingBatches = Math.max(0, totalBatches - completedBatches);
  const etaMs = avgPerBatch !== null ? avgPerBatch * remainingBatches : null;

  return (
    <div className="animate-slide-up space-y-6 rounded-2xl border bg-card p-8 text-center shadow-sm">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>

      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Running AI extraction</h2>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {statusLabel}
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-2">
        <Progress value={percent} />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>
            {totalBatches > 0 ? `Batch ${Math.min(completedBatches + 1, totalBatches)} of ${totalBatches}` : 'Preparing…'}
          </span>
          <span>{percent}%</span>
        </div>
      </div>

      <div className="mx-auto grid max-w-md grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg bg-muted/50 p-3">
          <div className="text-lg font-semibold tabular-nums">{extractedSoFar.toLocaleString()}</div>
          <div className="text-xs text-muted-foreground">Extracted</div>
        </div>
        <div className="rounded-lg bg-muted/50 p-3">
          <div className="text-lg font-semibold tabular-nums">{skippedSoFar.toLocaleString()}</div>
          <div className="text-xs text-muted-foreground">Skipped</div>
        </div>
        <div className="rounded-lg bg-muted/50 p-3">
          <div className="text-lg font-semibold tabular-nums">
            {etaMs !== null ? `~${formatDuration(etaMs)}` : '—'}
          </div>
          <div className="text-xs text-muted-foreground">Est. remaining</div>
        </div>
      </div>

      <Button variant="ghost" size="sm" onClick={onCancel} className="text-muted-foreground">
        <XCircle />
        Cancel import
      </Button>
    </div>
  );
}
