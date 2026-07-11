'use client';

import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { cn } from '@/lib/utils';

interface VirtualizedTableProps<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  rowHeight?: number;
  maxHeight?: string;
  getRowClassName?: (row: T) => string | undefined;
  emptyMessage?: string;
  /** Accessible name for the scrollable region — table cells have no focusable content of
   * their own, so without this a keyboard-only user has no way to know what they've tabbed
   * into, and (see `tabIndex` below) no way to scroll it at all. */
  ariaLabel: string;
}

/**
 * A single reusable virtualized, sticky-header, horizontally + vertically scrollable table
 * used for both the raw CSV preview and the AI-extracted results. Only the row/column count
 * that's actually visible (plus a small overscan) is ever mounted, so a CSV with thousands of
 * rows stays smooth instead of degrading with DOM size — the two call sites differ only in
 * their column definitions, not in scroll/virtualization behavior, so that logic lives here
 * exactly once.
 */
export function VirtualizedTable<T>({
  columns,
  data,
  rowHeight = 44,
  maxHeight = '28rem',
  getRowClassName,
  emptyMessage = 'No rows to display.',
  ariaLabel,
}: VirtualizedTableProps<T>) {
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });
  const parentRef = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });

  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-dashed p-12 text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  const virtualRows = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const paddingTop = virtualRows[0]?.start ?? 0;
  const lastRow = virtualRows[virtualRows.length - 1];
  const paddingBottom = lastRow ? totalSize - lastRow.end : 0;

  return (
    <div
      ref={parentRef}
      role="region"
      aria-label={ariaLabel}
      // Cells hold plain text/badges, not focusable controls, so without this the region is
      // unreachable — and its scroll position unmovable — for a keyboard-only user.
      tabIndex={0}
      className="scrollbar-thin relative overflow-auto rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      style={{ maxHeight }}
    >
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  className="whitespace-nowrap border-b px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {paddingTop > 0 && (
            <tr aria-hidden>
              <td style={{ height: paddingTop }} />
            </tr>
          )}
          {virtualRows.map((virtualRow) => {
            const row = rows[virtualRow.index];
            if (!row) return null;
            return (
              <tr
                key={row.id}
                className={cn('border-b transition-colors last:border-b-0 hover:bg-muted/40', getRowClassName?.(row.original))}
                style={{ height: rowHeight }}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="max-w-xs truncate whitespace-nowrap px-4 py-2 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
          {paddingBottom > 0 && (
            <tr aria-hidden>
              <td style={{ height: paddingBottom }} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
