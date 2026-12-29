/**
 * Which lab is this page for, and what's the logged-in user allowed to do?
 *  - production: from the subdomain (carelab.labdost.online)
 *  - demo:       from the path (/l/carelab/...)
 */
import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from './api';
import type { Branding, Me, PublicConfig } from './types';

export type LabCtx = { slug: string; base: string; demoMode: boolean };
export const LabContext = createContext<LabCtx | null>(null);
export function useLab() {
  const v = useContext(LabContext);
  if (!v) throw new Error('useLab outside LabContext');
  return v;
}

export function slugFromHostname(hostname: string, baseDomain: string): string | null {
  if (!hostname.endsWith('.' + baseDomain)) return null;
  const sub = hostname.slice(0, -(baseDomain.length + 1));
  return sub && !sub.includes('.') ? sub : null;
}

export function useConfig() {
  return useQuery({ queryKey: ['config'], queryFn: () => api<PublicConfig>('/public/config'), staleTime: Infinity });
}

/** The logged-in user. `null` = not logged in (or still needs the 2-step code). */
export function useMe() {
  const { slug } = useLab();
  return useQuery({
    queryKey: ['me', slug], // per lab, so one lab's answer is never reused for another
    queryFn: async () => {
      try { return await api<Me>('/me'); } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    retry: false,
  });
}

/** The screen still checks, but the SERVER decides: hiding a button is convenience, not security. */
export function can(me: Me | null | undefined, perm: string) {
  return !!me && (me.user.isOwner || me.permissions.includes(perm));
}

/** The lab's brand (public: the login page needs it). */
export function useBranding() {
  const { slug } = useLab();
  return useQuery({ queryKey: ['branding', slug], queryFn: () => api<Branding>('/public/branding'), staleTime: 60_000 });
}

/** Logo address. In demo mode an <img> can't send the X-Lab header, so the lab goes in the address. */
export function useLogoUrl(version: number | null | undefined) {
  const { slug, base } = useLab();
  if (version == null) return null;
  return `/api/public/logo?v=${version}${base ? `&lab=${encodeURIComponent(slug)}` : ''}`;
}
