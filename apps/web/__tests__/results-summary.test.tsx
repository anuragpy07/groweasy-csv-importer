import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ImportStats } from '@groweasy/shared';
import { ResultsSummary } from '@/components/importer/results-summary';

const stats: ImportStats = {
  totalRows: 10,
  imported: 7,
  skipped: 3,
  duplicatesRemoved: 1,
  batchesProcessed: 2,
  batchesFailed: 0,
  processingTimeMs: 1500,
};

describe('ResultsSummary', () => {
  it('renders every stat tile with its value', () => {
    render(<ResultsSummary stats={stats} />);

    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('Imported')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Skipped')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('Duplicates removed')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.getByText('1.5s')).toBeInTheDocument();
  });

  it('formats sub-second processing time in milliseconds', () => {
    render(<ResultsSummary stats={{ ...stats, processingTimeMs: 250 }} />);
    expect(screen.getByText('250ms')).toBeInTheDocument();
  });
});
