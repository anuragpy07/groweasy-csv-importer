'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import type { SkippedRecord } from '@groweasy/shared';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { VirtualizedTable } from './virtualized-table';

interface SkippedRecordsPanelProps {
  skipped: SkippedRecord[];
}

const REASON_LABEL: Record<SkippedRecord['reason'], string> = {
  missing_contact_info: 'No email or phone',
  ai_batch_failed: 'AI batch failed',
  invalid_ai_output: 'Invalid AI output',
};

export function SkippedRecordsPanel({ skipped }: SkippedRecordsPanelProps) {
  const [open, setOpen] = useState(false);

  const columns = useMemo<ColumnDef<SkippedRecord, unknown>[]>(
    () => [
      { id: 'sourceRow', header: 'Row', accessorFn: (r) => r.sourceRow + 1, cell: (info) => info.getValue<number>() },
      {
        id: 'reason',
        header: 'Reason',
        accessorFn: (r) => r.reason,
        cell: (info) => <Badge variant="warning">{REASON_LABEL[info.getValue<SkippedRecord['reason']>()]}</Badge>,
      },
      { id: 'message', header: 'Detail', accessorFn: (r) => r.message, cell: (info) => info.getValue<string>() },
      {
        id: 'raw',
        header: 'Raw row data',
        accessorFn: (r) => r.raw,
        cell: (info) => (
          <span className="text-xs text-muted-foreground">{JSON.stringify(info.getValue<Record<string, string>>())}</span>
        ),
      },
    ],
    [],
  );

  if (skipped.length === 0) return null;

  return (
    <div className="rounded-xl border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <Badge variant="warning">{skipped.length}</Badge>
          <span className="text-sm font-medium">Skipped rows</span>
          <span className="text-xs text-muted-foreground">— rows without a usable email or phone</span>
        </div>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="border-t p-4 pt-3">
          <VirtualizedTable columns={columns} data={skipped} maxHeight="20rem" rowHeight={40} ariaLabel="Skipped rows" />
        </div>
      )}
    </div>
  );
}
