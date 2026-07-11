import { AlertTriangle, CheckCircle2, Copy, Layers, Timer } from 'lucide-react';
import type { ImportStats } from '@groweasy/shared';
import { Card, CardContent } from '@/components/ui/card';

interface ResultsSummaryProps {
  stats: ImportStats;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function ResultsSummary({ stats }: ResultsSummaryProps) {
  const tiles = [
    {
      label: 'Imported',
      value: stats.imported,
      icon: CheckCircle2,
      tone: 'text-success',
    },
    {
      label: 'Skipped',
      value: stats.skipped,
      icon: AlertTriangle,
      tone: 'text-warning',
    },
    {
      label: 'Duplicates removed',
      value: stats.duplicatesRemoved,
      icon: Copy,
      tone: 'text-muted-foreground',
    },
    {
      label: 'Batches processed',
      value: `${stats.batchesProcessed - stats.batchesFailed}/${stats.batchesProcessed}`,
      icon: Layers,
      tone: stats.batchesFailed > 0 ? 'text-warning' : 'text-muted-foreground',
    },
    {
      label: 'Processing time',
      value: formatDuration(stats.processingTimeMs),
      icon: Timer,
      tone: 'text-muted-foreground',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((tile) => (
        <Card key={tile.label}>
          <CardContent className="flex items-center gap-3 p-4">
            <tile.icon className={`h-5 w-5 shrink-0 ${tile.tone}`} />
            <div>
              <div className="text-xl font-semibold tabular-nums leading-tight">{tile.value}</div>
              <div className="text-xs text-muted-foreground">{tile.label}</div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
