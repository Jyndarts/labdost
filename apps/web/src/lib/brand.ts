/**
 * Applies a lab's accent colour to the whole lab website by overriding the theme's colour variables.
 * Everything coloured "primary" (buttons, active menu, focus rings) follows automatically.
 */
import { useEffect } from 'react';

/** Relative luminance (WCAG): 0 = black, 1 = white. */
export function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** WCAG contrast ratio between two colours (1 to 21). Text on buttons needs at least 4.5 to be easy to read. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** White or near-black text, whichever reads better on this colour. */
export const textOn = (hex: string) => (contrast(hex, '#ffffff') >= contrast(hex, '#111827') ? '#ffffff' : '#111827');

const VARS = ['--primary', '--primary-foreground', '--ring'] as const;

export function useAccent(hex: string | null | undefined) {
  useEffect(() => {
    const root = document.documentElement.style;
    if (!hex) return;
    root.setProperty('--primary', hex);
    root.setProperty('--primary-foreground', textOn(hex));
    root.setProperty('--ring', hex);
    return () => VARS.forEach((v) => root.removeProperty(v)); // leaving the lab = back to Labdost colours
  }, [hex]);
}

/** Shrinks an image in the browser before upload (max 512 px wide/high), keeping transparency. */
export async function shrinkImage(file: File, max = 512): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('LOGO_NOT_IMAGE');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    let out = canvas.toDataURL('image/png');
    if (out.length > 380_000) out = canvas.toDataURL('image/webp', 0.9); // big photo-like logos: WebP is much smaller
    return out;
  } finally { URL.revokeObjectURL(url); }
}
