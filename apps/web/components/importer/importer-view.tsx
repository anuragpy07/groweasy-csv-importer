'use client';

import { useEffect, useRef } from 'react';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { useCsvUpload, type UploadStep } from '@/hooks/use-csv-upload';
import { CsvPreviewTable } from './csv-preview-table';
import { ErrorState } from './error-state';
import { ImportProgress } from './import-progress';
import { ResultsPanel } from './results-panel';
import { Stepper } from './stepper';
import { UploadDropzone } from './upload-dropzone';

const STEP_REGION_LABEL: Record<UploadStep, string> = {
  idle: 'Step 1 of 4: Upload a CSV file',
  previewing: 'Step 2 of 4: Preview your data',
  processing: 'Step 3 of 4: AI import in progress',
  completed: 'Step 4 of 4: Import results',
  error: 'Import failed',
};

export function ImporterView() {
  const { state, selectFile, confirmImport, cancelImport, reset, retry } = useCsvUpload();
  const stepRegionRef = useRef<HTMLDivElement>(null);

  // Wizard-style flows that swap their main content on every transition need to move focus
  // there explicitly — otherwise a keyboard/screen-reader user's focus is left on a button
  // that just disappeared (e.g. "Confirm & run AI import"), silently stranding them. Moving
  // focus to a labelled region also gives screen readers a concise announcement of what step
  // they landed on, without the noise of an aria-live region re-reading an entire results table.
  useEffect(() => {
    stepRegionRef.current?.focus();
  }, [state.step]);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              G
            </div>
            <div>
              <p className="text-sm font-semibold leading-none">GrowEasy</p>
              <p className="text-xs text-muted-foreground">AI CSV Importer</p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="container max-w-5xl space-y-8 py-10">
        <div className="space-y-2 text-center sm:text-left">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Import leads from any CSV</h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Upload a lead export from anywhere — Facebook, Google Ads, Excel, another CRM, or a manual
            spreadsheet — and let AI map it onto the GrowEasy CRM schema.
          </p>
        </div>

        <Stepper step={state.step} />

        <div ref={stepRegionRef} tabIndex={-1} className="outline-none" aria-label={STEP_REGION_LABEL[state.step]}>
          {state.step === 'idle' && <UploadDropzone onFileSelected={selectFile} />}

          {state.step === 'previewing' && state.preview && (
            <CsvPreviewTable preview={state.preview} onConfirm={confirmImport} onReset={reset} />
          )}

          {state.step === 'processing' && state.progress && (
            <ImportProgress progress={state.progress} onCancel={cancelImport} />
          )}

          {state.step === 'completed' && state.payload && (
            <ResultsPanel payload={state.payload} onStartNewImport={reset} />
          )}

          {state.step === 'error' && (
            <ErrorState message={state.errorMessage ?? 'Something went wrong.'} onRetry={retry} onReset={reset} />
          )}
        </div>
      </main>
    </div>
  );
}
