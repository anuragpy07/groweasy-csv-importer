'use client';

import { useMemo } from 'react';
import { FileText, RotateCcw, Sparkles } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { CsvPreview } from '@/hooks/use-csv-upload';
import { VirtualizedTable } from './virtualized-table';

interface CsvPreviewTableProps {
  preview: CsvPreview;
  onConfirm: () => void;
  onReset: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CsvPreviewTable({ preview, onConfirm, onReset }: CsvPreviewTableProps) {
  const columns = useMemo<ColumnDef<Record<string, string>, unknown>[]>(
    () =>
      preview.headers.map((header) => ({
        id: header,
        header,
        accessorFn: (row) => row[header] ?? '',
        cell: (info) => {
          const value = info.getValue<string>();
          return value ? value : <span className="text-muted-foreground/50">—</span>;
        },
      })),
    [preview.headers],
  );

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-medium leading-tight">{preview.file.name}</p>
            <p className="text-xs text-muted-foreground">{formatFileSize(preview.file.size)}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{preview.rows.length.toLocaleString()} rows</Badge>
          <Badge variant="secondary">{preview.headers.length} columns</Badge>
        </div>
      </div>

      <VirtualizedTable columns={columns} data={preview.rows} maxHeight="26rem" ariaLabel="CSV preview" />

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          This is a raw preview only — no AI processing has run yet. Confirm to map these rows onto the
          GrowEasy CRM schema.
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" onClick={onReset}>
            <RotateCcw />
            Choose a different file
          </Button>
          <Button onClick={onConfirm}>
            <Sparkles />
            Confirm &amp; run AI import
          </Button>
        </div>
      </div>
    </div>
  );
}
