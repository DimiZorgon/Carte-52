import Link from 'next/link';

export interface SiteHeaderProps {
  isAuthenticated?: boolean;
  username?: string | null;
}

export function SiteHeader({
  isAuthenticated = false,
  username = null,
}: SiteHeaderProps) {
  return (
    <header className="w-full border-b border-[#C7A243]/30 bg-[#0B1410] text-[#F2EFE8]">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[#F2EFE8] hover:text-[#D4AF37]"
        >
          <picture>
            <source srcSet="/icons/icon-192.avif" type="image/avif" />
            <source srcSet="/icons/icon-192.webp" type="image/webp" />
            <img
              src="/icons/icon-192.png"
              alt="Emblème Carte-52"
              width={34}
              height={34}
              className="h-8.5 w-8.5 rounded-md border border-[#C7A243]/50"
            />
          </picture>
          <span className="flex flex-col leading-none">
            <span className="font-serif text-lg font-bold tracking-tight text-[#F2EFE8]">
              Carte-52
            </span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#D4AF37]">
              Marmotte
            </span>
          </span>
        </Link>

        <nav
          aria-label="Navigation principale"
          className="flex flex-wrap items-center gap-2 text-xs font-semibold"
        >
          <Link
            href="/rules"
            className="rounded-md border border-[#F2EFE8]/15 bg-[#131E19] px-3 py-2 text-[#F2EFE8] hover:border-[#C7A243]/60 hover:text-[#D4AF37]"
          >
            Règles
          </Link>

          {isAuthenticated ? (
            <>
              <Link
                href="/friends"
                className="rounded-md border border-[#F2EFE8]/15 bg-[#131E19] px-3 py-2 text-[#F2EFE8] hover:border-[#C7A243]/60 hover:text-[#D4AF37]"
              >
                Amis
              </Link>
              <Link
                href="/profile"
                className="rounded-md border border-[#C7A243]/55 bg-[#143D2B] px-3 py-2 text-[#F2EFE8] hover:border-[#D4AF37]"
              >
                {username?.trim() || 'Profil'}
              </Link>
            </>
          ) : (
            <Link
              href="/auth"
              className="rounded-md bg-[#D4AF37] px-3.5 py-2 text-[#0B1410] hover:bg-[#C7A243]"
            >
              Connexion
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
