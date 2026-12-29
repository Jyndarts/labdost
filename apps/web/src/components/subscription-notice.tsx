import { Link } from 'react-router-dom';
import { can, useLab, useMe } from '@/lib/lab';
import { cn } from '@/lib/utils';

/**
 * The renewal/quota banner (doc 03 ADR-05b, doc 02 §5.1):
 * warn 7 days before the end (30 days for terms of 3+ months), red on the last day,
 * and when 80% / 100% of the invoices are used.
 */
export function SubscriptionNotice() {
  const me = useMe().data;
  const { base } = useLab();
  if (!me) return null;
  const canPay = can(me, 'subscription.manage');
  const action = canPay
    ? <Link to={`${base}/subscription`} className="font-semibold underline underline-offset-2">Open Subscription</Link>
    : <span>Please tell the lab owner.</span>;

  let tone: 'warn' | 'danger' | null = null;
  let text = '';
  const { status } = me.lab;
  const { endsAt, balance, termInvoices, termMonths } = me.plan;

  if (status === 'pending_payment') { tone = 'warn'; text = 'Your lab is not active yet. Choose a plan and send your payment to start.'; }
  else if (status === 'expired') { tone = 'danger'; text = 'Your plan has ended. Renew to keep creating invoices.'; }
  else if (status === 'suspended') { tone = 'danger'; text = 'This lab is suspended. Please contact Labdost support.'; }
  else if (endsAt) {
    const daysLeft = Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86_400_000);
    const warnAt = termMonths >= 3 ? 30 : 7;
    if (balance <= 0) { tone = 'danger'; text = `All invoices are used${balance < 0 ? ` (${-balance} from the 5% grace)` : ''}. Buy a top-up or upgrade.`; }
    else if (daysLeft <= 1) { tone = 'danger'; text = 'Your plan ends tomorrow. Renew today so unused invoices carry over.'; }
    else if (daysLeft <= warnAt) { tone = 'warn'; text = `Your plan ends in ${daysLeft} days. Renew before it ends so unused invoices carry over.`; }
    else if (termInvoices > 0 && balance <= termInvoices * 0.2) { tone = 'warn'; text = `Only ${balance} invoices left in your plan.`; }
  }
  if (!tone) return null;

  return (
    <div className={cn('border-b px-4 py-2 text-center text-sm',
      tone === 'warn' ? 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200')}>
      {text} {action}
    </div>
  );
}
