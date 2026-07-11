'use client';

import { useMemo, useState } from 'react';
import { Copy, Search } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { CRM_FIELD_ORDER, type CrmRecord } from '@groweasy/shared';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { VirtualizedTable } from './virtualized-table';

interface ResultsTableProps {
  records: CrmRecord[];
}

const STATUS_BADGE_VARIANT: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  SALE_DONE: 'success',
  GOOD_LEAD_FOLLOW_UP: 'secondary',
  DID_NOT_CONNECT: 'warning',
  BAD_LEAD: 'destructive',
};

function EmptyCell() {
  return <span className="text-muted-foreground/50">—</span>;
}

export function ResultsTable({ records }: ResultsTableProps) {
  const [search, setSearch] = useState('');
  // The input stays instantly responsive (bound to `search`); the potentially-expensive
  // filter over the full record set only re-runs 250ms after the user stops typing, so a
  // large import (thousands of rows) doesn't re-filter on every keystroke.
  const debouncedSearch = useDebouncedValue(search, 250);

  const filtered = useMemo(() => {
    if (!debouncedSearch.trim()) return records;
    const query = debouncedSearch.trim().toLowerCase();
    return records.filter((record) =>
      [record.name, record.email, record.mobile_without_country_code, record.company, record.city]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(query)),
    );
  }, [records, debouncedSearch]);

  const columns = useMemo<ColumnDef<CrmRecord, unknown>[]>(() => {
    const fieldColumns: ColumnDef<CrmRecord, unknown>[] = CRM_FIELD_ORDER.map((field) => ({
      id: field,
      header: field,
      accessorFn: (row) => row[field],
      cell: (info) => {
        const value = info.getValue<string | null>();
        if (!value) return <EmptyCell />;
        if (field === 'crm_status') {
          return <Badge variant={STATUS_BADGE_VARIANT[value] ?? 'secondary'}>{value}</Badge>;
        }
        if (field === 'data_source') {
          return <Badge variant="outline">{value}</Badge>;
        }
        return value;
      },
    }));

    const actionColumn: ColumnDef<CrmRecord, unknown> = {
      id: 'actions',
      header: '',
      cell: (info) => (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          aria-label="Copy record as JSON"
          onClick={() => {
            navigator.clipboard.writeText(JSON.stringify(info.row.original, null, 2));
            toast.success('Record copied as JSON');
          }}
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>
      ),
    };

    return [actionColumn, ...fieldColumns];
  }, []);

  return (
    <div className="space-y-3">
      <div className="relative max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search name, email, phone, company…"
          className="pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <VirtualizedTable
        columns={columns}
        data={filtered}
        maxHeight="32rem"
        ariaLabel="Imported CRM records"
        emptyMessage={search ? 'No records match your search.' : 'No records were imported.'}
      />
    </div>
  );
}
