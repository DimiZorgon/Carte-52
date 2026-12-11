'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  HONEYPOT_FIELD_NAME,
  isHoneypotTriggered,
  validateRoomCode,
} from '@/lib/validation';

interface HomePlayPanelProps {
  isAuthenticated: boolean;
}

export function HomePlayPanel({ isAuthenticated }: HomePlayPanelProps) {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleCreate = () => {
    if (!isAuthenticated) {
      router.push('/auth?next=%2Froom%2FNEW%3Fcreate%3D1');
      return;
    }
    router.push('/room/NEW?create=1');
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isHoneypotTriggered(honeypot)) {
      setError('Soumission refusée par la vérification anti-spam.');
      return;
    }

    const validation = validateRoomCode(roomCode);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    const cleaned = validation.value;
    if (!isAuthenticated) {
      router.push(`/auth?next=${encodeURIComponent(`/room/${cleaned}`)}`);
      return;
    }
    router.push(`/room/${cleaned}`);
  };

  return (
    <div className="w-full max-w-md space-y-3">
      <button
        type="button"
        onClick={handleCreate}
        data-testid="create-room-btn"
        className="w-full inline-flex items-center justify-center rounded-md bg-[#D4AF37] hover:bg-[#C7A243] px-5 py-3 text-sm font-bold text-[#0B1410] transition-colors cursor-pointer"
      >
        Lancer une partie
      </button>

      <form onSubmit={handleJoin} noValidate className="space-y-1.5 relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[9999px] h-px w-px overflow-hidden opacity-0"
        >
          <label htmlFor="home-join-website">Site web</label>
          <input
            id="home-join-website"
            type="text"
            name={HONEYPOT_FIELD_NAME}
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={roomCode}
            onChange={(e) => {
              setRoomCode(e.target.value.toUpperCase());
              if (error) {
                setError(null);
              }
            }}
            maxLength={10}
            placeholder="Code salon (ex. A7K9P2)"
            aria-label="Code du salon à rejoindre"
            aria-invalid={Boolean(error)}
            data-testid="join-room-input"
            className="flex-1 min-w-0 rounded-md border border-[#F2EFE8]/20 bg-[#131E19] px-3.5 py-2.5 text-sm font-mono uppercase tracking-widest text-[#F2EFE8] placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-[#B7C4BC] focus:border-[#D4AF37] focus:outline-none"
          />
          <button
            type="submit"
            data-testid="join-room-btn"
            className="rounded-md border border-[#C7A243]/50 bg-[#143D2B] hover:border-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#F2EFE8] transition-colors cursor-pointer"
          >
            Rejoindre
          </button>
        </div>

        {error ? (
          <p role="alert" className="text-xs font-medium text-[#F2B8B5]">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
