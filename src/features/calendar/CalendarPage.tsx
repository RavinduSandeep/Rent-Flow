import { useMemo, useState } from 'react';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, format,
  addMonths, addWeeks, addDays, isSameMonth, isSameDay, parseISO,
} from 'date-fns';
import { Button, Card, CardBody, EmptyState, PageHeader } from '@/components/ui';
import { clsx } from 'clsx';
import { useCalendarEvents, TYPE_META, type CalEvent, type CalEventType } from './useCalendarEvents';
import { CalendarEventDrawer } from './CalendarEventDrawer';

type View = 'month' | 'week' | 'day' | 'agenda';
const ALL_TYPES = Object.keys(TYPE_META) as CalEventType[];

export function CalendarPage() {
  const events = useCalendarEvents();
  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState(new Date());
  const [enabled, setEnabled] = useState<Set<CalEventType>>(new Set(ALL_TYPES));
  const [selected, setSelected] = useState<CalEvent | null>(null);

  const filtered = useMemo(() => (events ?? []).filter((e) => enabled.has(e.type)), [events, enabled]);
  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    filtered.forEach((e) => { const a = m.get(e.day) ?? []; a.push(e); m.set(e.day, a); });
    return m;
  }, [filtered]);

  function shift(dir: number) {
    if (view === 'month') setCursor((c) => addMonths(c, dir));
    else if (view === 'week') setCursor((c) => addWeeks(c, dir));
    else if (view === 'day') setCursor((c) => addDays(c, dir));
    else setCursor((c) => addDays(c, dir * 14));
  }
  const toggle = (t: CalEventType) => setEnabled((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n; });

  const title =
    view === 'month' ? format(cursor, 'MMMM yyyy')
      : view === 'week' ? `${format(startOfWeek(cursor), 'dd MMM')} – ${format(endOfWeek(cursor), 'dd MMM yyyy')}`
        : view === 'day' ? format(cursor, 'EEEE, dd MMM yyyy')
          : 'Upcoming';

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle={title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex overflow-hidden rounded-lg border border-slate-300">
              {(['month', 'week', 'day', 'agenda'] as View[]).map((v) => (
                <button key={v} onClick={() => setView(v)} className={clsx('px-3 py-1.5 text-xs font-medium capitalize', view === v ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>{v}</button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <Button variant="secondary" onClick={() => shift(-1)} aria-label="Previous">‹</Button>
              <Button variant="secondary" onClick={() => setCursor(new Date())}>Today</Button>
              <Button variant="secondary" onClick={() => shift(1)} aria-label="Next">›</Button>
            </div>
          </div>
        }
      />

      {/* Type filters (§45) — icon + label, not colour alone */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {ALL_TYPES.map((t) => {
          const on = enabled.has(t);
          const m = TYPE_META[t];
          return (
            <button key={t} onClick={() => toggle(t)} className={clsx('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium', on ? `${m.chip} border-transparent` : 'border-slate-200 bg-white text-slate-400')}>
              <span>{m.icon}</span>{m.label}
            </button>
          );
        })}
      </div>

      {view === 'month' && <MonthView cursor={cursor} byDay={byDay} onSelect={setSelected} />}
      {view === 'week' && <WeekView cursor={cursor} byDay={byDay} onSelect={setSelected} />}
      {view === 'day' && <DayView cursor={cursor} byDay={byDay} onSelect={setSelected} />}
      {view === 'agenda' && <AgendaView cursor={cursor} filtered={filtered} onSelect={setSelected} />}

      {selected && <CalendarEventDrawer event={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function Chip({ e, onSelect }: { e: CalEvent; onSelect: (e: CalEvent) => void }) {
  const m = TYPE_META[e.type];
  return (
    <button onClick={() => onSelect(e)} className={clsx('flex w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[10px]', m.chip)}>
      <span aria-hidden>{m.icon}</span>
      <span className="truncate">{e.title} · {e.subtitle}</span>
    </button>
  );
}

function MonthView({ cursor, byDay, onSelect }: { cursor: Date; byDay: Map<string, CalEvent[]>; onSelect: (e: CalEvent) => void }) {
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(cursor)), end: endOfWeek(endOfMonth(cursor)) });
  return (
    <Card>
      <CardBody className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-400">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="py-1">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const evs = byDay.get(key) ?? [];
              return (
                <div key={key} className={clsx('min-h-[92px] rounded border p-1', isSameMonth(day, cursor) ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50')}>
                  <div className={clsx('mb-0.5 text-xs', isSameDay(day, new Date()) ? 'inline-grid h-5 w-5 place-items-center rounded-full bg-brand-600 font-bold text-white' : 'text-slate-400')}>{format(day, 'd')}</div>
                  <div className="space-y-0.5">
                    {evs.slice(0, 3).map((e) => <Chip key={e.id} e={e} onSelect={onSelect} />)}
                    {evs.length > 3 && <div className="pl-1 text-[10px] text-slate-400">+{evs.length - 3} more</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

function WeekView({ cursor, byDay, onSelect }: { cursor: Date; byDay: Map<string, CalEvent[]>; onSelect: (e: CalEvent) => void }) {
  const days = eachDayOfInterval({ start: startOfWeek(cursor), end: endOfWeek(cursor) });
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {days.map((day) => {
        const key = format(day, 'yyyy-MM-dd');
        const evs = byDay.get(key) ?? [];
        return (
          <Card key={key}>
            <CardBody className="p-2">
              <div className={clsx('mb-1 text-xs font-medium', isSameDay(day, new Date()) ? 'text-brand-600' : 'text-slate-500')}>{format(day, 'EEE dd')}</div>
              <div className="space-y-1">
                {evs.length === 0 ? <div className="text-[10px] text-slate-300">—</div> : evs.map((e) => <Chip key={e.id} e={e} onSelect={onSelect} />)}
              </div>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}

function DayView({ cursor, byDay, onSelect }: { cursor: Date; byDay: Map<string, CalEvent[]>; onSelect: (e: CalEvent) => void }) {
  const evs = byDay.get(format(cursor, 'yyyy-MM-dd')) ?? [];
  if (evs.length === 0) return <EmptyState title="Nothing scheduled for this day" />;
  return (
    <div className="space-y-2">
      {evs.map((e) => <EventRow key={e.id} e={e} onSelect={onSelect} />)}
    </div>
  );
}

function AgendaView({ cursor, filtered, onSelect }: { cursor: Date; filtered: CalEvent[]; onSelect: (e: CalEvent) => void }) {
  const start = format(cursor, 'yyyy-MM-dd');
  const end = format(addDays(cursor, 30), 'yyyy-MM-dd');
  const upcoming = filtered.filter((e) => e.day >= start && e.day <= end);
  if (upcoming.length === 0) return <EmptyState title="No events in the next 30 days" />;
  const groups = new Map<string, CalEvent[]>();
  upcoming.forEach((e) => { const a = groups.get(e.day) ?? []; a.push(e); groups.set(e.day, a); });
  return (
    <div className="space-y-3">
      {Array.from(groups.entries()).map(([day, evs]) => (
        <div key={day}>
          <div className="mb-1 text-xs font-semibold uppercase text-slate-400">{format(parseISO(day), 'EEEE, dd MMM yyyy')}</div>
          <div className="space-y-2">{evs.map((e) => <EventRow key={e.id} e={e} onSelect={onSelect} />)}</div>
        </div>
      ))}
    </div>
  );
}

function EventRow({ e, onSelect }: { e: CalEvent; onSelect: (e: CalEvent) => void }) {
  const m = TYPE_META[e.type];
  return (
    <button onClick={() => onSelect(e)} className="flex w-full items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50">
      <span className={clsx('grid h-8 w-8 flex-shrink-0 place-items-center rounded-full', m.chip)}>{m.icon}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-slate-800">{e.title} <span className="text-xs font-normal text-slate-400">· {m.label}</span></div>
        <div className="truncate text-sm text-slate-500">{e.subtitle}</div>
      </div>
      <span className="text-xs text-slate-400">{format(parseISO(e.at), 'h:mm a')}</span>
    </button>
  );
}
