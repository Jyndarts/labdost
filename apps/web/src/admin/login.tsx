import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { api, messageOf } from '@/lib/api';
import { Field } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** Password AND the 6-digit code, always, in one step (the server refuses either alone). */
export function AdminLogin() {
  const qc = useQueryClient();
  const [f, setF] = useState({ email: '', password: '', code: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      await api('/admin/auth/login', { method: 'POST', body: f });
      await qc.invalidateQueries({ queryKey: ['admin-me'] });
    } catch (err) { setError(messageOf(err)); setF({ ...f, code: '' }); } finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <ShieldAlert className="mx-auto mb-2 size-8 text-amber-500" />
          <CardTitle>Labdost Superadmin</CardTitle>
          <CardDescription>Only on this computer. Password and 6-digit code.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4" onSubmit={submit}>
            <Field label="Email" htmlFor="ae"><Input id="ae" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoFocus /></Field>
            <Field label="Password" htmlFor="ap"><Input id="ap" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
            <Field label="6-digit code" htmlFor="ac">
              <Input id="ac" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code}
                onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} required className="tracking-[0.3em]" />
            </Field>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <Button type="submit" disabled={busy || f.code.length !== 6}>{busy ? 'Checking…' : 'Log in'}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
