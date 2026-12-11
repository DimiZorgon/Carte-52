export const HONEYPOT_FIELD_NAME = 'website';

export type ValidationResult<T = string> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const ROOM_CODE_REGEX = /^[A-Z0-9]{4,10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_REGEX = /^[\p{L}\p{N} _.-]{2,24}$/u;
const FRIEND_SEARCH_REGEX = /^[\p{L}\p{N} _-]{1,32}$/u;
const ASCII_CONTROL_REGEX = /[\u0000-\u001f\u007f]/;

export function isHoneypotTriggered(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  return true;
}

export function validateRoomCode(raw: unknown): ValidationResult {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      error: 'Le code du salon est requis.',
    };
  }
  const normalized = raw.trim().toUpperCase();
  if (!ROOM_CODE_REGEX.test(normalized)) {
    return {
      ok: false,
      error:
        'Le code du salon doit contenir entre 4 et 10 caractères alphanumériques (A–Z, 0–9).',
    };
  }
  return { ok: true, value: normalized };
}

export function validateEmail(raw: unknown): ValidationResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Adresse e-mail requise.' };
  }
  if (ASCII_CONTROL_REGEX.test(raw)) {
    return { ok: false, error: 'Format d’adresse e-mail invalide.' };
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 254) {
    return {
      ok: false,
      error: 'L’adresse e-mail doit contenir au maximum 254 caractères.',
    };
  }
  if (!EMAIL_REGEX.test(normalized)) {
    return { ok: false, error: 'Format d’adresse e-mail invalide.' };
  }
  return { ok: true, value: normalized };
}

export function validatePassword(raw: unknown): ValidationResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Mot de passe requis.' };
  }
  if (ASCII_CONTROL_REGEX.test(raw)) {
    return {
      ok: false,
      error: 'Le mot de passe contient des caractères non autorisés.',
    };
  }
  if (raw.length < 6 || raw.length > 128) {
    return {
      ok: false,
      error: 'Le mot de passe doit contenir entre 6 et 128 caractères.',
    };
  }
  return { ok: true, value: raw };
}

export function validateUsername(raw: unknown): ValidationResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Pseudonyme requis.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 24) {
    return {
      ok: false,
      error: 'Le pseudonyme doit contenir entre 2 et 24 caractères.',
    };
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      ok: false,
      error:
        'Le pseudonyme ne peut contenir que des lettres, chiffres, espaces, tirets, points ou underscores.',
    };
  }
  return { ok: true, value: trimmed };
}

export function validateFriendSearchQuery(raw: unknown): ValidationResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Terme de recherche requis.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 32) {
    return {
      ok: false,
      error: 'La recherche doit contenir entre 1 et 32 caractères.',
    };
  }
  if (!FRIEND_SEARCH_REGEX.test(trimmed)) {
    return {
      ok: false,
      error:
        'Utilisez uniquement des lettres, chiffres, espaces, tirets ou underscores.',
    };
  }
  return { ok: true, value: trimmed };
}

export function sanitizeNextPath(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string' || ASCII_CONTROL_REGEX.test(raw)) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\')
  ) {
    return fallback;
  }
  return trimmed;
}
