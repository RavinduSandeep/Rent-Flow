import { clsx } from 'clsx';

// Renders an item's English name with the Sinhala name beneath it (§4/§6/§7/§8/§9).
// Reused in inventory, rental select, returns, reminders and the QR result panel so
// both languages appear consistently across the app.
export function ItemName({
  en,
  si,
  sub,
  className,
}: {
  en: string;
  si?: string;
  sub?: string;
  className?: string;
}) {
  return (
    <div className={clsx('leading-tight', className)}>
      <div className="font-medium text-slate-800">{en}</div>
      {si && <div className="si text-sm text-slate-500">{si}</div>}
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  );
}
