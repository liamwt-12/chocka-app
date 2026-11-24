import './globals.css';
// Stellar only: every rule in it is scoped to html[data-brand="stellar"] or an .sl- class.
import './stellar.css';
import type { Metadata } from 'next';
import { tenantCssVars } from '@/lib/tenant';
import { getRequestTenant } from '@/lib/tenant-request';
import { TenantProvider } from '@/lib/tenant-context';

// Both of these read the request's Host (via the x-tenant-slug header), which
// makes every page under this layout server-rendered rather than prerendered.
// That is the accepted cost of serving two brands from one deploy — see
// lib/tenant-request.ts.

export function generateMetadata(): Metadata {
  const t = getRequestTenant();
  return {
    title: t.meta.title,
    description: t.meta.description,
    // Omitted entirely for tenants without an icon, so Chocka keeps the
    // browser default it has always had rather than inheriting Stellar's star.
    ...(t.iconSvg && t.iconPng
      ? {
          icons: {
            icon: [
              { url: t.iconSvg, type: 'image/svg+xml' },
              { url: t.iconPng, sizes: '512x512', type: 'image/png' },
            ],
            apple: [{ url: t.iconPng, sizes: '512x512' }],
          },
        }
      : {}),
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const tenant = getRequestTenant();
  return (
    <html lang={tenant.slug === 'stellar' ? 'en-GB' : 'en'} data-brand={tenant.slug}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: `:root{${tenantCssVars(tenant)}}` }} />
      </head>
      <body style={{ fontFamily: "var(--bd)", background: 'var(--cream)', color: 'var(--text)' }}>
        <TenantProvider tenant={tenant}>{children}</TenantProvider>
      </body>
    </html>
  );
}
