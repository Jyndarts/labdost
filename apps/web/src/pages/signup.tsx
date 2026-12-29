import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { api, messageOf } from '@/lib/api';
import { useConfig } from '@/lib/lab';
import { Field } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** "Carelab Diagnostics" → "carelab-diagnostics" (the lab's web address). */
const toSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

export function SignupPage() {
  const config = useConfig().data!;
  const nav = useNavigate();
  const [f, setF] = useState({ labName: '', slug: '', phone: '', city: '', ownerName: '', ownerEmail: '', password: '' });
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = config.labFrom === 'header' ? `${location.host}/l/${f.slug || 'your-lab'}` : `${f.slug || 'your-lab'}.${config.baseDomain}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      const r = await api<{ slug: string; url: string }>('/public/signup', { method: 'POST', body: { ...f, city: f.city || undefined } });
      if (config.labFrom === 'header') nav(`/l/${r.slug}/login`);
      else window.location.href = r.url;
    } catch (err) { setError(messageOf(err)); } finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-[90vh] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <Link to="/" className="mb-2 flex items-center gap-2 font-semibold"><FlaskConical className="size-5 text-primary" /> Labdost</Link>
          <CardTitle>Create your lab</CardTitle>
          <CardDescription>Takes one minute. You’ll choose a plan and pay after logging in.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <Field label="Lab name" htmlFor="lab">
              <Input id="lab" value={f.labName} required minLength={2} autoFocus
                onChange={(e) => setF({ ...f, labName: e.target.value, slug: slugEdited ? f.slug : toSlug(e.target.value) })} />
            </Field>
            <Field label="Web address" htmlFor="slug" hint={`Your staff will open: ${address}`}>
              <Input id="slug" value={f.slug} required pattern="[a-z0-9][a-z0-9-]{1,28}[a-z0-9]"
                onChange={(e) => { setSlugEdited(true); setF({ ...f, slug: toSlug(e.target.value) }); }} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone / WhatsApp" htmlFor="phone"><Input id="phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required minLength={10} placeholder="03xx xxxxxxx" /></Field>
              <Field label="City" htmlFor="city"><Input id="city" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            </div>
            <Field label="Your name (owner)" htmlFor="owner"><Input id="owner" value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} required minLength={2} /></Field>
            <Field label="Your email (for logging in)" htmlFor="email"><Input id="email" type="email" value={f.ownerEmail} onChange={(e) => setF({ ...f, ownerEmail: e.target.value })} required /></Field>
            <Field label="Password" htmlFor="pw" hint="At least 10 characters."><Input id="pw" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} /></Field>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create lab'}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
