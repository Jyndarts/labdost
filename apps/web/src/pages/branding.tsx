import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, ImageUp, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf } from '@/lib/api';
import { contrast, shrinkImage, textOn } from '@/lib/brand';
import { useBranding, useLab, useLogoUrl } from '@/lib/lab';
import { Page } from '@/components/page';
import { Field } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const DEFAULT = '#00796b'; // close to Labdost's teal
const PRESETS = ['#00796b', '#1d4ed8', '#7c3aed', '#be123c', '#c2410c', '#15803d', '#0f172a', '#0e7490'];

/** White label basics: what patients and staff see is the lab's brand, not ours. */
export function BrandingPage() {
  const qc = useQueryClient();
  const { slug } = useLab();
  const b = useBranding().data;
  const savedLogo = useLogoUrl(b?.logoVersion);
  const [accent, setAccent] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [preview, setPreview] = useState<string | null>(null); // a newly chosen logo, before upload finishes
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!b) return;
    setAccent(b.accent); setPhone(b.phone ?? ''); setAddress(b.address ?? '');
  }, [b]);

  const refresh = () => { qc.invalidateQueries({ queryKey: ['branding', slug] }); };
  const save = useMutation({
    mutationFn: () => api('/settings/branding', { method: 'PUT', body: { accent, phone: phone || null, address: address || null } }),
    onSuccess: () => { toast.success('Branding saved'); refresh(); },
    onError: (e) => toast.error(messageOf(e)),
  });
  const upload = useMutation({
    mutationFn: (dataUrl: string) => api('/settings/logo', { method: 'PUT', body: { dataUrl } }),
    onSuccess: () => { toast.success('Logo updated'); setPreview(null); refresh(); },
    onError: (e) => { setPreview(null); toast.error(messageOf(e)); },
  });
  const remove = useMutation({
    mutationFn: () => api('/settings/logo', { method: 'DELETE' }),
    onSuccess: () => { toast.success('Logo removed'); refresh(); },
    onError: (e) => toast.error(messageOf(e)),
  });

  async function pick(f: File | undefined) {
    if (!f) return;
    try {
      const dataUrl = await shrinkImage(f);
      setPreview(dataUrl);
      upload.mutate(dataUrl);
    } catch { toast.error('Use a PNG, JPG or WebP image (SVG isn’t allowed for safety).'); }
    if (file.current) file.current.value = '';
  }

  const shown = accent ?? DEFAULT;
  const logo = preview ?? savedLogo;
  const weak = contrast(shown, '#ffffff') < 3; // too light: white page, light buttons = hard to see

  return (
    <Page title="Lab branding" description="Your logo and colour on your login page and top bar. Invoices, reports and the patient page will use them too.">
      <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        <div className="grid gap-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Logo</CardTitle><CardDescription>PNG, JPG or WebP. A wide logo on a transparent background looks best. It is resized for you.</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap items-center gap-4">
              <div className="flex h-20 w-48 items-center justify-center rounded-md border bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-2">
                {logo ? <img src={logo} alt="Lab logo" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted-foreground">No logo yet</span>}
              </div>
              <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
              <Button variant="outline" onClick={() => file.current?.click()} disabled={upload.isPending}><ImageUp className="size-4" /> {logo ? 'Change logo' : 'Upload logo'}</Button>
              {savedLogo && <Button variant="ghost" onClick={() => remove.mutate()} disabled={remove.isPending}><Trash2 className="size-4" /> Remove</Button>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Colour</CardTitle><CardDescription>Used for buttons, the selected menu item and highlights.</CardDescription></CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {PRESETS.map((c) => (
                  <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setAccent(c)}
                    className={cn('size-9 rounded-full ring-offset-2 ring-offset-background transition', shown === c && 'ring-2 ring-foreground')} style={{ background: c }} />
                ))}
                <label className="ml-2 flex items-center gap-2 text-sm text-muted-foreground">
                  Custom <input type="color" value={shown} onChange={(e) => setAccent(e.target.value)} className="h-9 w-12 cursor-pointer rounded border bg-transparent" />
                </label>
                {accent && <Button variant="ghost" size="sm" onClick={() => setAccent(null)}>Use Labdost default</Button>}
              </div>
              {weak && <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400"><TriangleAlert className="size-4" /> This colour is very light: buttons will be hard to see on a white page. A darker shade works better.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Contact details for patients</CardTitle><CardDescription>Shown on your login page now, and on reports later.</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="041-1234567" /></Field>
              <Field label="Address"><Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="Main Bazaar, Chishtian" /></Field>
            </CardContent>
          </Card>
          <div><Button onClick={() => save.mutate()} disabled={save.isPending}>Save colour and contact details</Button></div>
        </div>

        {/* Live preview: what staff will see. */}
        <div className="lg:sticky lg:top-20 lg:self-start">
          <p className="mb-2 text-sm font-medium text-muted-foreground">Preview</p>
          <div className="overflow-hidden rounded-xl border bg-background shadow-sm">
            <div className="flex h-12 items-center gap-2 border-b bg-card px-3">
              {logo ? <img src={logo} alt="" className="h-7 max-w-28 object-contain" /> : <span className="flex size-7 items-center justify-center rounded-md" style={{ background: shown, color: textOn(shown) }}><FlaskConical className="size-4" /></span>}
              <span className="truncate text-sm font-semibold">{b?.name}</span>
              <span className="ml-auto rounded-md px-2 py-1 text-xs font-medium" style={{ background: `${shown}1a`, color: shown }}>Dashboard</span>
            </div>
            <div className="grid place-items-center p-6">
              <div className="w-full max-w-64 rounded-lg border bg-card p-4 text-center">
                {logo ? <img src={logo} alt="" className="mx-auto mb-2 h-10 max-w-40 object-contain" /> : <FlaskConical className="mx-auto mb-2 size-7" style={{ color: shown }} />}
                <p className="text-sm font-semibold">{b?.name}</p>
                <p className="mb-3 text-xs text-muted-foreground">Staff login</p>
                <div className="mb-2 h-7 rounded-md border" /><div className="mb-3 h-7 rounded-md border" />
                <div className="rounded-md py-1.5 text-xs font-medium" style={{ background: shown, color: textOn(shown) }}>Log in</div>
                {(phone || address) && <p className="mt-3 text-[11px] text-muted-foreground">{[phone, address].filter(Boolean).join(' · ')}</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Page>
  );
}
