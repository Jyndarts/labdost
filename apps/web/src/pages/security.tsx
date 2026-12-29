import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf } from '@/lib/api';
import { Page } from '@/components/page';
import { Field } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** 2-step login: password + a 6-digit code from Google Authenticator / Microsoft Authenticator. */
export function SecurityPage() {
  const qc = useQueryClient();
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [done, setDone] = useState(false);

  const setup = useMutation({
    mutationFn: () => api<{ otpauthUrl: string }>('/auth/2fa/setup', { method: 'POST' }),
    onSuccess: async (r) => setQr(await QRCode.toDataURL(r.otpauthUrl, { width: 220, margin: 1 })),
    onError: (e) => toast.error(messageOf(e)),
  });
  const enable = useMutation({
    mutationFn: () => api('/auth/2fa/enable', { method: 'POST', body: { code } }),
    onSuccess: () => { setDone(true); setQr(null); toast.success('2-step login is on'); qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => toast.error(messageOf(e)),
  });

  return (
    <Page title="2-step login" description="Even if someone learns your password, they can’t log in without your phone.">
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="text-base">Authenticator app</CardTitle>
          <CardDescription>Use Google Authenticator or Microsoft Authenticator (free).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {done ? (
            <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400"><ShieldCheck className="size-5" /> 2-step login is on for your account.</p>
          ) : !qr ? (
            <Button className="w-fit" onClick={() => setup.mutate()} disabled={setup.isPending}>Set up 2-step login</Button>
          ) : (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); enable.mutate(); }}>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Open the app and tap <b>+</b> → <b>Scan a QR code</b>.</li>
                <li>Scan this code.</li>
                <li>Type the 6-digit code the app shows.</li>
              </ol>
              <img src={qr} alt="QR code for the authenticator app" className="size-[220px] rounded-md border bg-white p-2" />
              <Field label="6-digit code" htmlFor="tcode">
                <Input id="tcode" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required className="w-40 tracking-[0.3em]" />
              </Field>
              <Button type="submit" className="w-fit" disabled={enable.isPending || code.length !== 6}>Turn on</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
