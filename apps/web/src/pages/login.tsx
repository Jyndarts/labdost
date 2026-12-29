import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { api, messageOf } from '@/lib/api';
import { useBranding, useLab, useLogoUrl } from '@/lib/lab';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** The lab's own branded login page (white label: the lab's name, not ours, is the headline). */
export function LoginPage() {
  const { slug } = useLab();
  const qc = useQueryClient();
  const lab = useQuery({ queryKey: ['public-lab', slug], queryFn: () => api<{ name: string }>('/public/lab'), retry: false });
  const brand = useBranding().data;
  const logo = useLogoUrl(brand?.logoVersion);
  const [step, setStep] = useState<'password' | 'code'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      if (step === 'password') {
        const r = await api<{ mfaRequired: boolean }>('/auth/login', { method: 'POST', body: { email, password } });
        if (r.mfaRequired) { setStep('code'); return; }
      } else {
        await api('/auth/mfa', { method: 'POST', body: { code } });
      }
      // Fresh start: drop anything cached from an earlier login (in demo mode all labs share one address).
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'config' && q.queryKey[0] !== 'me' });
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      setError(messageOf(err));
    } finally { setBusy(false); }
  }

  if (lab.isError) {
    return <div className="p-16 text-center text-muted-foreground">No lab found at this address.</div>;
  }

  return (
    <div className="flex min-h-[85vh] items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          {logo ? (
            <img src={logo} alt={`${brand?.name ?? ''} logo`} className="mx-auto mb-2 h-14 max-w-56 object-contain" />
          ) : (
            <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FlaskConical className="size-6" />
            </div>
          )}
          <CardTitle className="text-lg">{lab.data?.name ?? ' '}</CardTitle>
          <CardDescription>{step === 'password' ? 'Staff login' : 'Enter the 6-digit code from your authenticator app'}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            {step === 'password' ? (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
              </>
            ) : (
              <div className="grid gap-1.5">
                <Label htmlFor="code">Code</Label>
                <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus className="text-center text-lg tracking-[0.4em]" />
              </div>
            )}
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : step === 'password' ? 'Log in' : 'Verify'}</Button>
          </form>
          {(brand?.phone || brand?.address) && <p className="mt-6 text-center text-xs text-muted-foreground">{[brand.phone, brand.address].filter(Boolean).join(' · ')}</p>}
          <p className="mt-2 text-center text-[11px] text-muted-foreground/70">Powered by Labdost</p>
        </CardContent>
      </Card>
    </div>
  );
}
