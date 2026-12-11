import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  coupeCard,
  createCuratedMiniDeal,
} from '../../src/lib/mini-marmotte-engine.ts';
import {
  sanitizeNextPath,
  validateEmail,
  validatePassword,
} from '../../src/lib/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '../..');

test('sanitizeNextPath rejects ASCII control characters (CR, LF, NUL, US, DEL)', () => {
  const controlPayloads = [
    '/room/ABC\r\nSet-Cookie: evil=1',
    '/profile\n',
    '/friends\u0000',
    '/rules\u001f',
    '/auth\u007f',
  ];

  for (const payload of controlPayloads) {
    assert.equal(
      sanitizeNextPath(payload, '/fallback'),
      '/fallback',
      `Expected control-char payload to fall back: ${JSON.stringify(payload)}`,
    );
  }

  assert.equal(sanitizeNextPath('/room/NEW?create=1'), '/room/NEW?create=1');
});

test('validateEmail and validatePassword reject ASCII control characters', () => {
  const badEmails = [
    'user@exemple.fr\r\n',
    'user\u0000@exemple.fr',
    '\u001buser@exemple.fr',
    'user@exemple.fr\u007f',
  ];
  for (const email of badEmails) {
    const res = validateEmail(email);
    assert.equal(res.ok, false, `Expected validateEmail to reject ${JSON.stringify(email)}`);
  }
  assert.deepEqual(validateEmail(' Joueur@Exemple.FR '), {
    ok: true,
    value: 'joueur@exemple.fr',
  });

  const badPasswords = [
    'secret\n123',
    'secret\r123',
    'secret\u0000123',
    'secret\u001f123',
    'secret\u007f123',
  ];
  for (const password of badPasswords) {
    const res = validatePassword(password);
    assert.equal(
      res.ok,
      false,
      `Expected validatePassword to reject ${JSON.stringify(password)}`,
    );
  }
  assert.deepEqual(validatePassword('secret123'), { ok: true, value: 'secret123' });
});

test('coupeCard with empty deck and single discard sets empty-deck message without penalty card', () => {
  const base = createCuratedMiniDeal();
  // Visitor card 0 is 10♠, top discard is 7♥ -> invalid cut.
  const emptyDeckState = {
    ...base,
    deck: [],
    discardPile: [base.discardPile[base.discardPile.length - 1]],
  };

  const next = coupeCard(emptyDeckState, 0);
  assert.equal(next.lastActionKind, 'error');
  assert.equal(next.visitorHand.length, base.visitorHand.length);
  assert.equal(next.visitorHand[0].revealedToVisitor, true);
  assert.equal(next.deck.length, 0);
  assert.match(next.statusMessage, /aucune carte restante en pioche pour la pénalité/);
  assert.doesNotMatch(next.statusMessage, /\+1 carte de pénalité/);
});

test('coupeCard with empty deck but >=2 discard cards replenishes deck and adds 1 penalty card', () => {
  const base = createCuratedMiniDeal();
  const replenishState = {
    ...base,
    deck: [],
    discardPile: [
      { instanceId: 'extra-2c', suit: 'CLUBS', rank: '2' },
      base.discardPile[base.discardPile.length - 1],
    ],
  };

  const next = coupeCard(replenishState, 0);
  assert.equal(next.lastActionKind, 'error');
  assert.equal(next.visitorHand.length, base.visitorHand.length + 1);
  assert.match(next.statusMessage, /\+1 carte de pénalité/);
});

test('AuthForm and FriendsView do not use dimmed /60 placeholder opacity on dark inputs', () => {
  for (const relPath of [
    'src/components/social/AuthForm.tsx',
    'src/components/social/FriendsView.tsx',
  ]) {
    const content = fs.readFileSync(path.join(WEB_ROOT, relPath), 'utf8');
    assert.doesNotMatch(
      content,
      /placeholder:text-\[#B7C4BC\]\/\d+/,
      `${relPath} must use full-opacity placeholder:text-[#B7C4BC] for WCAG AA contrast`,
    );
  }
});
