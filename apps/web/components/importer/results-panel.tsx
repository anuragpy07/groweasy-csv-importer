'use client';

import { Download, FileJson, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import type { UploadResponsePayload } from '@groweasy/shared';
import { Button } from '@/components/ui/button';
import { downloadRecordsAsCsv, downloadRecordsAsJson } from '@/lib/export.util';
import { ResultsSummary } from './results-summary';
import { ResultsTable } from './results-table';
import { SkippedRecordsPanel } from './skipped-records-panel';

interface ResultsPanelProps {
  payload: UploadResponsePayload;
  onStartNewImport: () => void;
}

export function ResultsPanel({ payload, onStartNewImport }: ResultsPanelProps) {
  return (
    <div className="animate-slide-up space-y-6">
      <ResultsSummary stats={payload.stats} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-muted-foreground">Imported records</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={payload.records.length === 0}
            onClick={() => {
              downloadRecordsAsCsv(payload.records);
              toast.success('CSV downloaded');
            }}
          >
            <Download />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={payload.records.length === 0}
            onClick={() => {
              downloadRecordsAsJson(payload.records);
              toast.success('JSON downloaded');
            }}
          >
            <FileJson />
            Export JSON
          </Button>
          <Button size="sm" onClick={onStartNewImport}>
            <RotateCcw />
            Import another file
          </Button>
        </div>
      </div>

      <ResultsTable records={payload.records} />
      <SkippedRecordsPanel skipped={payload.skipped} />
    </div>
  );
}
