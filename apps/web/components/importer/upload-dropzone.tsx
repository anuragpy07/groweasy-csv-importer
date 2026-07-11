'use client';

import { useCallback, useRef, useState } from 'react';
import { FileSpreadsheet, UploadCloud } from 'lucide-react';
import { MAX_CSV_FILE_SIZE_MB } from '@/lib/csv-parse.util';
import { cn } from '@/lib/utils';

interface UploadDropzoneProps {
  onFileSelected: (file: File) => void;
  disabled?: boolean;
}

export function UploadDropzone({ onFileSelected, disabled }: UploadDropzoneProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const dragCounter = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file) onFileSelected(file);
    },
    [onFileSelected],
  );

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label="Upload a CSV file by dragging it here or pressing Enter to browse"
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragActive(true);
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        dragCounter.current += 1;
        if (!disabled) setIsDragActive(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragCounter.current -= 1;
        if (dragCounter.current <= 0) setIsDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragCounter.current = 0;
        setIsDragActive(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        'group relative flex cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-10 text-center transition-all duration-200 sm:p-16',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        isDragActive ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-border hover:border-primary/50 hover:bg-muted/30',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        data-testid="csv-file-input"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div
        className={cn(
          'flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform duration-200',
          isDragActive && 'scale-110',
        )}
      >
        {isDragActive ? <FileSpreadsheet className="h-7 w-7" /> : <UploadCloud className="h-7 w-7" />}
      </div>

      <div className="space-y-1.5">
        <p className="text-base font-semibold">
          {isDragActive ? 'Drop your CSV to upload' : 'Drag & drop your CSV here'}
        </p>
        <p className="text-sm text-muted-foreground">
          or click to browse — any lead export works, up to {MAX_CSV_FILE_SIZE_MB}MB
        </p>
      </div>

      <p className="text-xs text-muted-foreground">
        Facebook Lead Ads · Google Ads · Excel exports · Real estate CRMs · Manual spreadsheets
      </p>
    </div>
  );
}
