'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface RulesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RulesDrawer({ isOpen, onClose }: RulesDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    closeBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0B1410]/85 p-0 md:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rules-drawer-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: '100%', opacity: 0.7 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-2xl md:rounded-xl bg-[#0F3122] border border-[#C7A243]/55 p-5 text-[#F2EFE8]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F2EFE8]/15">
              <h2 id="rules-drawer-title" className="font-serif text-lg font-bold text-[#D4AF37]">
                Aide-mémoire — Marmotte
              </h2>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label="Fermer les règles"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#131E19] border border-[#F2EFE8]/15 hover:border-[#C7A243] text-[#F2EFE8] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs text-[#F2EFE8]">
              <section>
                <h3 className="uppercase tracking-wider text-[#D4AF37] font-semibold mb-2">
                  Valeurs (score le plus bas)
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <span className="font-mono font-bold text-[#D4AF37]">10</span> = 0 pt
                  </div>
                  <div className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <span className="font-mono font-bold text-[#D4AF37]">As</span> = 1 pt
                  </div>
                  <div className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <span className="font-mono font-bold text-[#D4AF37]">2–9</span> = valeur
                  </div>
                  <div className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <span className="font-mono font-bold text-[#D4AF37]">J · Q · K</span> = 10 pts
                  </div>
                </div>
              </section>

              <section>
                <h3 className="uppercase tracking-wider text-[#D4AF37] font-semibold mb-2">
                  Pouvoirs à la défausse
                </h3>
                <ul className="space-y-1.5 text-[#B7C4BC]">
                  <li className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <strong className="text-[#F2EFE8]">Roi (K) :</strong> espionner 1 carte sur la table.
                  </li>
                  <li className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <strong className="text-[#F2EFE8]">Dame (Q) :</strong> échanger 2 cartes à l’aveugle.
                  </li>
                  <li className="rounded-lg bg-[#131E19] px-3 py-2 border border-[#F2EFE8]/12">
                    <strong className="text-[#F2EFE8]">Valet (J) :</strong> +1 tour supplémentaire.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5 text-[#B7C4BC] leading-relaxed">
                <h3 className="uppercase tracking-wider text-[#D4AF37] font-semibold mb-1">
                  Coupes &amp; Marmotte
                </h3>
                <p>
                  Glissez une carte de même rang que la défausse vers la zone Coupe. Erreur = +1 carte.
                </p>
                <p>
                  <strong className="text-[#F2EFE8]">Marmotte !</strong> lance le dernier tour des autres joueurs. Pénalité <strong className="text-[#F2B8B5]">×2</strong> si vous n’êtes pas #1.
                </p>
              </section>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
