import { expect, test, type Locator, type Page } from '@playwright/test';

async function activateCard(locator: Locator, isTouch: boolean): Promise<void> {
  if (isTouch) {
    await locator.tap();
  } else {
    await locator.click();
  }
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function boxesOverlap(a: Box, b: Box, tolerancePx = 1): boolean {
  const horiz =
    a.x < b.x + b.width - tolerancePx && a.x + a.width > b.x + tolerancePx;
  const vert =
    a.y < b.y + b.height - tolerancePx && a.y + a.height > b.y + tolerancePx;
  return horiz && vert;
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
}

test.describe('Mobile & Desktop Table Ergonomics Audit', () => {
  test('6-card hand + 7 opponents: zero scroll overflow, >=64x92 cards, zero zone overlap, multi-select + drag to DropZone', async ({
    page,
  }, testInfo) => {
    const isTouch = Boolean(testInfo.project.use.hasTouch);
    const suffix = Date.now().toString().slice(-6);
    await authenticateTestUser(page, `e2e-ergo-${suffix}`, `Ergo${suffix}`);

    await page.goto('/room/NEW?create=1');
    await expect(page.getByTestId('room-code-display')).toBeVisible();

    // Configure 8 max players and 6 cards per player
    await page.getByRole('button', { name: '8', exact: true }).click();
    await page.getByRole('button', { name: '6 cartes', exact: true }).click();

    // Add 7 bots (8 players total: 1 human + 7 opponents in opponent arc)
    const addBotBtn = page.getByTestId('add-bot-easy');
    for (let i = 0; i < 7; i++) {
      await addBotBtn.click();
    }
    await expect(page.getByText('8 / 8 joueurs')).toBeVisible();

    await page.getByTestId('start-game-btn').click();
    await expect(page.getByTestId('game-table')).toBeVisible();

    // Complete INITIAL_PEEK
    const peekReadyBtn = page.getByTestId('peek-ready-btn');
    await expect(peekReadyBtn).toBeVisible();

    const localHandCards = page.locator(
      '[data-testid="local-hand-zone"] [data-card-id]',
    );
    await expect(localHandCards).toHaveCount(6);
    await activateCard(localHandCards.nth(0), isTouch);
    await activateCard(localHandCards.nth(1), isTouch);
    await peekReadyBtn.click();

    // Wait for TURN_ACTION (human is seat 0 -> activePlayerId in round 1)
    await expect(page.getByTestId('draw-deck-btn')).toBeVisible({
      timeout: 15_000,
    });

    // 1. Assert zero vertical/horizontal scroll overflow
    const scrollMetrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollY: window.scrollY,
      scrollX: window.scrollX,
    }));
    expect(scrollMetrics.scrollHeight).toBeLessThanOrEqual(
      scrollMetrics.innerHeight,
    );
    expect(scrollMetrics.scrollWidth).toBeLessThanOrEqual(
      scrollMetrics.innerWidth,
    );

    // 2. Assert every local player card is >= 64x92 and within horizontal viewport
    const cardBoxes: Box[] = [];
    for (let i = 0; i < 6; i++) {
      const box = await localHandCards.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(64);
      expect(box!.height).toBeGreaterThanOrEqual(92);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(
        scrollMetrics.innerWidth + 1,
      );
      cardBoxes.push(box!);
    }

    // 3. Assert zero bounding-box overlap between opponent arc, center zone, and local hand zone
    const headerBox = await page.locator('header').first().boundingBox();
    const opponentBox = await page.getByTestId('opponent-arc').boundingBox();
    const centerBox = await page.getByTestId('center-zone').boundingBox();
    const handZoneBox = await page
      .getByTestId('local-hand-zone')
      .boundingBox();

    expect(headerBox).not.toBeNull();
    expect(opponentBox).not.toBeNull();
    expect(centerBox).not.toBeNull();
    expect(handZoneBox).not.toBeNull();

    expect(boxesOverlap(headerBox!, opponentBox!)).toBe(false);
    expect(boxesOverlap(opponentBox!, centerBox!)).toBe(false);
    expect(boxesOverlap(centerBox!, handZoneBox!)).toBe(false);

    // 4. Multi-select tap (translateY(-14px)) + drag toward DropZone without scrolling
    const yBeforeTap0 = cardBoxes[0]!.y;
    const yBeforeTap1 = cardBoxes[1]!.y;

    await activateCard(localHandCards.nth(0), isTouch);
    await activateCard(localHandCards.nth(1), isTouch);

    await expect(localHandCards.nth(0)).toHaveAttribute('data-selected', 'true');
    await expect(localHandCards.nth(1)).toHaveAttribute('data-selected', 'true');

    // Allow spring animation to settle
    await page.waitForTimeout(250);
    const boxAfterTap0 = await localHandCards.nth(0).boundingBox();
    const boxAfterTap1 = await localHandCards.nth(1).boundingBox();
    expect(boxAfterTap0).not.toBeNull();
    expect(boxAfterTap1).not.toBeNull();
    expect(yBeforeTap0 - boxAfterTap0!.y).toBeGreaterThanOrEqual(10);
    expect(yBeforeTap1 - boxAfterTap1!.y).toBeGreaterThanOrEqual(10);

    // Drag the selected fan toward DropZone
    const dropZoneBox = await page
      .getByTestId('coupe-dropzone')
      .boundingBox();
    expect(dropZoneBox).not.toBeNull();

    const startX = boxAfterTap0!.x + boxAfterTap0!.width / 2;
    const startY = boxAfterTap0!.y + boxAfterTap0!.height / 2;
    const targetX = dropZoneBox!.x + dropZoneBox!.width / 2;
    const targetY = dropZoneBox!.y + dropZoneBox!.height / 2;

    if (isTouch) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: startX, y: startY, id: 1 }],
      });
      const steps = 12;
      for (let step = 1; step <= steps; step++) {
        const curX = startX + ((targetX - startX) * step) / steps;
        const curY = startY + ((targetY - startY) * step) / steps;
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: curX, y: curY, id: 1 }],
        });
        await page.waitForTimeout(16);
      }
      const midScrollY = await page.evaluate(() => window.scrollY);
      expect(midScrollY).toBe(0);

      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    } else {
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(targetX, targetY, { steps: 12 });

      const midScrollY = await page.evaluate(() => window.scrollY);
      expect(midScrollY).toBe(0);

      await page.mouse.up();
    }

    const endScrollY = await page.evaluate(() => window.scrollY);
    expect(endScrollY).toBe(0);

    // Verify the coupe drop was processed (either success -> 4 cards or fail penalty -> 7 cards, plus FX banner)
    await expect(async () => {
      const count = await localHandCards.count();
      expect(count).not.toBe(6);
    }).toPass({ timeout: 5_000 });
  });
});
