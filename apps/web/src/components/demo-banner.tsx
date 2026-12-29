import { TriangleAlert } from 'lucide-react';

/** Free demo hosting has weak backups and may sleep: it must never hold real patients. */
export function DemoBanner() {
  return (
    <div className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-center text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <TriangleAlert className="size-4 shrink-0" />
      <span><b>Demo / trial.</b> Use sample data only. Don’t enter real patient information here.</span>
    </div>
  );
}
