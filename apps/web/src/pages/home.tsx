import { Link } from 'react-router-dom';
import { Building2, FileText, FlaskConical, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const FEATURES = [
  { icon: FileText, title: 'Invoices to reports', text: 'Reception, sample, results, approval and printed report in one flow.' },
  { icon: Building2, title: 'All your branches', text: 'Collection centers share one system, each with its own invoice numbers.' },
  { icon: ShieldCheck, title: 'Safe by design', text: 'Every lab’s data is walled off. Each staff member has their own login and permissions.' },
  { icon: Smartphone, title: 'Doctors log in free', text: 'Referring doctors see their patients’ reports at no extra cost.' },
  { icon: Wallet, title: 'Fair pricing', text: 'From Rs 1,500 a month for 350 invoices. Pay for 1 to 12 months. Unused invoices carry over when you renew on time.' },
];

export function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-8">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><FlaskConical className="size-5" /></span>
          Labdost
        </div>
        <Button asChild variant="outline"><Link to="/signup">Create your lab</Link></Button>
      </header>
      <section className="py-16 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Your lab’s best friend.</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">Simple, modern software for pathology labs in Pakistan: invoices, results, reports and money, in one place.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg"><Link to="/signup">Create your lab</Link></Button>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <Card key={f.title}>
            <CardContent className="grid gap-2">
              <f.icon className="size-5 text-primary" />
              <h3 className="font-medium">{f.title}</h3>
              <p className="text-sm text-muted-foreground">{f.text}</p>
            </CardContent>
          </Card>
        ))}
      </section>
      <footer className="mt-16 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} Labdost · labdost.online</footer>
    </div>
  );
}
