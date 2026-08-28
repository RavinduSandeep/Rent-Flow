import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/db/database';
import { searchCustomers, searchItems } from '@/repositories/search';
import { Input } from '@/components/ui';
import type { Customer, Item, Rental } from '@/domain/types';

interface Result {
  kind: 'customer' | 'item' | 'rental';
  id: string;
  primary: string;
  secondary: string;
  to: string;
}

// Global search across customers, items and rentals (§46), including bilingual item names.
export function GlobalSearch() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const [customers, items, rentals] = await Promise.all([
        searchCustomers(term, 5),
        searchItems(term, { activeOnly: false, limit: 5 }),
        db.rentals.filter((r) => r.rental_no.toLowerCase().includes(term.toLowerCase())).limit(5).toArray(),
      ]);
      if (cancelled) return;
      const out: Result[] = [
        ...customers.map((c: Customer) => ({
          kind: 'customer' as const,
          id: c.id,
          primary: c.company_name || c.full_name,
          secondary: `${c.customer_no} · ${c.primary_phone}`,
          to: `/customers/${c.id}`,
        })),
        ...items.map((i: Item) => ({
          kind: 'item' as const,
          id: i.id,
          primary: `${i.name_en}  ·  ${i.name_si}`,
          secondary: `${i.sku}`,
          to: `/inventory?focus=${i.id}`,
        })),
        ...rentals.map((r: Rental) => ({
          kind: 'rental' as const,
          id: r.id,
          primary: r.rental_no,
          secondary: r.status.replace(/_/g, ' '),
          to: `/rentals/${r.id}`,
        })),
      ];
      setResults(out);
      setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [q]);

  function go(r: Result) {
    setOpen(false);
    setQ('');
    navigate(r.to);
  }

  return (
    <div ref={boxRef} className="relative max-w-md">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        placeholder="Search customers, rentals, items (English or සිංහල)…"
      />
      {open && results.length > 0 && (
        <div className="absolute z-40 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          {results.map((r) => (
            <button
              key={`${r.kind}-${r.id}`}
              onClick={() => go(r)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
            >
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">{r.kind}</span>
              <span className="flex-1">
                <span className="block text-sm text-slate-800">{r.primary}</span>
                <span className="block text-xs text-slate-400">{r.secondary}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
