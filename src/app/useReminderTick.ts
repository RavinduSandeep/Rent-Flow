import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { evaluate } from '@/services/reminderService';

// Periodically re-evaluate reminder statuses while the app is open (§13/§44).
// This complements the on-load and post-action evaluations; the persisted DB rows are
// the source of truth, so a closed tab does not lose reminders — they are recomputed on
// next load. The real server cron for out-of-app channels is a later cloud phase.
export function useReminderTick(intervalMs = 5 * 60 * 1000) {
  const qc = useQueryClient();
  useEffect(() => {
    let active = true;
    const run = async () => {
      await evaluate();
      if (active) qc.invalidateQueries({ queryKey: ['reminders'] });
    };
    run();
    const id = setInterval(run, intervalMs);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [qc, intervalMs]);
}
