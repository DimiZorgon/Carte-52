import { expect, test, type Locator, type Page } from '@playwright/test';

async function activateControl(locator: Locator, isTouch: boolean): Promise<void> {
  if (isTouch) {
    await locator.tap();
  } else {
    await locator.click();
  }
}

async function authenticateTestUser(page: Page, userId: string, username: string) {
  await page.addInitScript(() => {
    const hidePortal = () => {
      if (!document.head) return false;
      if (!document.getElementById('e2e-hide-next-portal')) {
        const style = document.createElement('style');
        style.id = 'e2e-hide-next-portal';
        style.textContent =
          'nextjs-portal { display: none !important; pointer-events: none !important; visibility: hidden !important; }';
        document.head.appendChild(style);
      }
      return true;
    };
    if (!hidePortal()) {
      document.addEventListener('DOMContentLoaded', hidePortal, { once: true });
    }
  });
  const res = await page.request.post('/api/test-auth', {
    data: { userId, username },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { ok: boolean };
  expect(body.ok).toBe(true);
}

async function resolvePowerIfActive(page: Page, isTouch: boolean): Promise<void> {
  const kingConfirmBtn = page.getByTestId('king-confirm-btn');
  if (await kingConfirmBtn.isVisible().catch(() => false)) {
    // Select any card on the table (opponent or local) then confirm
    const anyCard = page.locator('[data-card-id]').first();
    await activateControl(anyCard, isTouch);
    await kingConfirmBtn.click();
    return;
  }

  const queenBanner = page.getByText('Touchez 2 cartes à échanger');
  if (await queenBanner.isVisible().catch(() => false)) {
    const cards = page.locator('[data-card-id]');
    const count = await cards.count();
    if (count >= 2) {
      await activateControl(cards.nth(0), isTouch);
      await activateControl(cards.nth(1), isTouch);
    }
  }
}

test.describe('End-to-End Game Flow', () => {
  test('create room -> add bots -> initial peek -> play turn -> call Marmotte -> RoundEndModal', async ({
    page,
  }, testInfo) => {
    const isTouch = Boolean(testInfo.project.use.hasTouch);
    const suffix = Date.now().toString().slice(-6);
    await authenticateTestUser(page, `e2e-flow-${suffix}`, `Joueur${suffix}`);

    await page.goto('/');
    await expect(page.getByTestId('create-room-btn')).toBeVisible();
    await page.getByTestId('create-room-btn').click();

    await expect(page).toHaveURL(/\/room\/[A-Z0-9]+/, { timeout: 25_000 });
    await expect(page.getByTestId('room-code-display')).toBeVisible();

    // Add 1 Easy bot (2 players total so turns resolve rapidly)
    await page.getByTestId('add-bot-easy').click();
    await expect(page.getByText('2 / 4 joueurs')).toBeVisible();

    // Start game
    const startBtn = page.getByTestId('start-game-btn');
    await expect(startBtn).toBeEnabled();
    await startBtn.click();

    // INITIAL_PEEK phase
    await expect(page.getByTestId('game-table')).toBeVisible();
    const peekReadyBtn = page.getByTestId('peek-ready-btn');
    await expect(peekReadyBtn).toBeVisible();

    const localCards = page.locator(
      '[data-testid="local-hand-zone"] [data-card-id]',
    );
    await expect(localCards).toHaveCount(4);

    // Peek 2 cards
    await activateControl(localCards.nth(0), isTouch);
    await activateControl(localCards.nth(1), isTouch);
    await expect(
      page.locator(
        '[data-testid="local-hand-zone"] [data-card-id] svg[aria-label]:not([aria-label^="Dos de carte"])',
      ),
    ).toHaveCount(2);

    // Confirm ready
    await peekReadyBtn.click();

    // Wait for our first TURN_ACTION
    const drawBtn = page.getByTestId('draw-deck-btn');
    await expect(drawBtn).toBeVisible({ timeout: 15_000 });

    // Full Turn: draw from deck -> discard or swap -> resolve any K/Q power
    await drawBtn.click();
    await expect(page.getByTestId('drawn-card-slot')).toBeVisible();

    const discardDrawnBtn = page.getByTestId('discard-drawn-btn');
    await expect(discardDrawnBtn).toBeVisible();
    await discardDrawnBtn.click();

    // Loop until round-end-modal appears (resolving any K/Q power and calling Marmotte on next human turn)
    const roundEndModal = page.getByTestId('round-end-modal');
    const callStopBtn = page.getByTestId('call-stop-btn');

    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      if (await roundEndModal.isVisible().catch(() => false)) {
        break;
      }

      await resolvePowerIfActive(page, isTouch);

      if (await callStopBtn.isVisible().catch(() => false)) {
        await callStopBtn.click();
      }

      await page.waitForTimeout(350);
    }

    await expect(roundEndModal).toBeVisible({ timeout: 15_000 });
    await expect(roundEndModal).toContainText('#1');
    await expect(roundEndModal).toContainText('#2');
    await expect(roundEndModal).toContainText('Brut:');
    await expect(roundEndModal).toContainText('Total:');
    await expect(roundEndModal).toContainText('Marmotte');
  });
});
