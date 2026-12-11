'use client';

import Link from 'next/link';
import { OPEN_COOKIE_SETTINGS_EVENT } from '@/components/legal/CookieConsent';
import { getContactEmail, PUBLISHER_NAME } from '@/lib/legal';

export function SiteFooter() {
  const contactEmail = getContactEmail();

  return (
    <footer className="w-full border-t border-[#C7A243]/25 bg-[#0B1410] text-[#B7C4BC]">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-xs">
          <p className="font-serif text-sm font-semibold text-[#F2EFE8]">
            {PUBLISHER_NAME} · Jeu de cartes Marmotte
          </p>
          <p>
            Contact :{' '}
            <a
              href={`mailto:${contactEmail}`}
              className="font-medium text-[#D4AF37] underline underline-offset-2 hover:text-[#F2EFE8]"
            >
              {contactEmail}
            </a>
          </p>
        </div>

        <nav
          aria-label="Navigation pied de page"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium"
        >
          <Link
            href="/rules"
            className="text-[#F2EFE8] hover:text-[#D4AF37] hover:underline underline-offset-2"
          >
            Règles
          </Link>
          <Link
            href="/cgu"
            className="text-[#F2EFE8] hover:text-[#D4AF37] hover:underline underline-offset-2"
          >
            CGU
          </Link>
          <Link
            href="/confidentialite"
            className="text-[#F2EFE8] hover:text-[#D4AF37] hover:underline underline-offset-2"
          >
            Confidentialité
          </Link>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT));
            }}
            data-testid="footer-manage-cookies-btn"
            className="rounded border border-[#C7A243]/50 bg-[#131E19] px-2.5 py-1 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer"
          >
            Gérer les cookies
          </button>
        </nav>
      </div>
    </footer>
  );
}
