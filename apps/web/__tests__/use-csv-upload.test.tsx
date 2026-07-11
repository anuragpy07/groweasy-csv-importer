import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadSseEvent } from '@groweasy/shared';

vi.mock('@/lib/csv-parse.util', () => ({
  parseCsvFile: vi.fn(),
}));

vi.mock('@/lib/api-client', () => {
  class ApiError extends Error {
    code: string;
    status: number;
    constructor(message: string, code: string, status: number) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return { streamCsvUpload: vi.fn(), ApiError };
});

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { parseCsvFile } from '@/lib/csv-parse.util';
import { ApiError, streamCsvUpload } from '@/lib/api-client';
import { toast } from 'sonner';
import { useCsvUpload } from '@/hooks/use-csv-upload';

const mockedParseCsvFile = vi.mocked(parseCsvFile);
const mockedStreamCsvUpload = vi.mocked(streamCsvUpload);
const mockedToastError = vi.mocked(toast.error);

function makeFile(name = 'leads.csv'): File {
  return new File(['name,email\nA,a@x.com'], name, { type: 'text/csv' });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useCsvUpload', () => {
  it('starts in the idle step', () => {
    const { result } = renderHook(() => useCsvUpload());
    expect(result.current.state.step).toBe('idle');
    expect(result.current.state.preview).toBeNull();
  });

  it('rejects a non-CSV file without changing state', async () => {
    const { result } = renderHook(() => useCsvUpload());

    await act(async () => {
      await result.current.selectFile(makeFile('leads.xlsx'));
    });

    expect(mockedToastError).toHaveBeenCalledWith('Please upload a .csv file.');
    expect(result.current.state.step).toBe('idle');
    expect(mockedParseCsvFile).not.toHaveBeenCalled();
  });

  it('moves to "previewing" once a CSV file is parsed', async () => {
    mockedParseCsvFile.mockResolvedValue({ headers: ['name', 'email'], rows: [{ name: 'A', email: 'a@x.com' }] });
    const { result } = renderHook(() => useCsvUpload());

    await act(async () => {
      await result.current.selectFile(makeFile());
    });

    expect(result.current.state.step).toBe('previewing');
    expect(result.current.state.preview?.headers).toEqual(['name', 'email']);
  });

  it('surfaces a toast and stays idle when client-side parsing fails', async () => {
    mockedParseCsvFile.mockRejectedValue(new Error('This CSV file has no data rows.'));
    const { result } = renderHook(() => useCsvUpload());

    await act(async () => {
      await result.current.selectFile(makeFile());
    });

    expect(mockedToastError).toHaveBeenCalledWith('This CSV file has no data rows.');
    expect(result.current.state.step).toBe('idle');
  });

  it('walks through processing to completed as SSE events arrive', async () => {
    mockedParseCsvFile.mockResolvedValue({ headers: ['name', 'email'], rows: [{ name: 'A', email: 'a@x.com' }] });

    let emit: ((event: UploadSseEvent) => void) | undefined;
    mockedStreamCsvUpload.mockImplementation((_file, options) => {
      emit = options?.onEvent;
      return new Promise(() => {
        /* resolved manually via emitted "done" event in the test body */
      });
    });

    const { result } = renderHook(() => useCsvUpload());

    await act(async () => {
      await result.current.selectFile(makeFile());
    });

    act(() => {
      result.current.confirmImport();
    });
    expect(result.current.state.step).toBe('processing');

    act(() => emit?.({ type: 'batches:planned', totalBatches: 2, batchSize: 25 }));
    expect(result.current.state.progress?.totalBatches).toBe(2);

    act(() =>
      emit?.({ type: 'batch:complete', batchIndex: 0, totalBatches: 2, extracted: 1, skipped: 0 }),
    );
    expect(result.current.state.progress?.completedBatches).toBe(1);
    expect(result.current.state.progress?.extractedSoFar).toBe(1);

    const payload = {
      records: [],
      skipped: [],
      stats: {
        totalRows: 1,
        imported: 1,
        skipped: 0,
        duplicatesRemoved: 0,
        batchesProcessed: 2,
        batchesFailed: 0,
        processingTimeMs: 10,
      },
    };
    act(() => emit?.({ type: 'done', payload }));

    expect(result.current.state.step).toBe('completed');
    expect(result.current.state.payload).toEqual(payload);
  });

  it('transitions to "error" when the upload stream rejects', async () => {
    mockedParseCsvFile.mockResolvedValue({ headers: ['name'], rows: [{ name: 'A' }] });
    mockedStreamCsvUpload.mockRejectedValue(new ApiError('AI provider is down', 'AI_PROVIDER_ERROR', 502));

    const { result } = renderHook(() => useCsvUpload());

    await act(async () => {
      await result.current.selectFile(makeFile());
    });
    act(() => {
      result.current.confirmImport();
    });

    await waitFor(() => expect(result.current.state.step).toBe('error'));
    expect(result.current.state.errorMessage).toBe('AI provider is down');
  });

  it('returns to idle on reset', async () => {
    mockedParseCsvFile.mockResolvedValue({ headers: ['name'], rows: [{ name: 'A' }] });
    const { result } = renderHook(() => useCsvUpload());

    await act(async () => {
      await result.current.selectFile(makeFile());
    });
    expect(result.current.state.step).toBe('previewing');

    act(() => result.current.reset());
    expect(result.current.state.step).toBe('idle');
    expect(result.current.state.preview).toBeNull();
  });
});
