import { cloneElement, isValidElement, useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Label + input. The label is always linked to its input (screen readers, and clicking the label focuses the box):
 * if no htmlFor is given, an id is made and put on the single child input.
 */
export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  const auto = useId();
  let id = htmlFor;
  let child = children;
  if (!id && isValidElement<{ id?: string }>(children)) {
    id = children.props.id ?? auto;
    child = cloneElement(children, { id });
  }
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {child}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** A plain native select: works everywhere, keyboard-friendly, no extra code. */
export function NativeSelect({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cn(
      'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30',
      className)} />
  );
}

/** Coloured status pill (PMS-style). */
export function Pill({ tone, children }: { tone: 'green' | 'grey' | 'amber' | 'red' | 'blue'; children: ReactNode }) {
  const tones = {
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    grey: 'bg-muted text-muted-foreground',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
    blue: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  };
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

/** Table header styled dark like PMS. */
export const thead = 'bg-slate-800 [&_th]:text-slate-100 [&_th]:font-medium dark:bg-slate-900 [&_tr]:hover:bg-slate-800';
