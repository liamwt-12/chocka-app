'use client';
/**
 * Phase 3 light touch for the internal pages (pilot admin, console) on the Stellar host:
 * Lato, square corners, no drop shadows. Marks <html> with .sl-admin while the page is
 * open; app/stellar.css does the rest. Renders nothing, changes no data, Stellar only.
 */
import { useEffect } from 'react';
import { useTenant } from '@/lib/tenant-context';

export default function StellarAdminSkin() {
  const stellar = useTenant().slug === 'stellar';
  useEffect(() => {
    if (!stellar) return;
    document.documentElement.classList.add('sl-admin');
    return () => document.documentElement.classList.remove('sl-admin');
  }, [stellar]);
  return null;
}
