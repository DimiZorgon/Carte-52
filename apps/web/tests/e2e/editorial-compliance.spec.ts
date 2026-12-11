import { expect, test, type Page } from '@playwright/test';

async function hideNextPortal(page: Page): Promise<void> {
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
}

test.describe('Editorial, Branding, Legal, GDPR, Form & Accessibility Compliance', () => {
  test('playable 1-click MarmotteMiniTable on /: draw, cut, K/Q/J powers, Marmotte ! & reset', async ({
    page,
  }) => {
    await hideNextPortal(page);
    await page.goto('/');

    const miniTable = page.getByTestId('marmotte-mini-table');
    await expect(miniTable).toBeVisible();
    await expect(page.locator('[data-testid^="demo-visitor-card-"]')).toHaveCount(4);
    await expect(page.locator('[data-testid^="demo-opponent-card-"]')).toHaveCount(4);

    // 1. Draw from deck (curated top is K♠) & discard -> triggers POWER_KING
    await page.getByTestId('demo-quick-draw-btn').click();
    await expect(page.getByTestId('demo-discard-drawn-btn')).toBeVisible();
    await page.getByTestId('demo-discard-drawn-btn').click();

    await expect(miniTable).toContainText('Roi · Voir une carte');
    await page.getByTestId('demo-opponent-card-0').click();
    await expect(page.getByTestId('demo-king-confirm-btn')).toBeVisible();
    await page.getByTestId('demo-king-confirm-btn').click();

    // 2. Reset curated deal so top discard is 7♥ again, then quick-cut 7♦ onto 7♥
    await page.getByTestId('demo-reset-curated-btn').click();
    const quickCutBtn = page.getByTestId('demo-quick-cut-btn');
    await expect(quickCutBtn).toBeVisible();
    await quickCutBtn.click();
    await expect(page.locator('[data-testid^="demo-visitor-card-"]')).toHaveCount(3);

    // 3. Direct 1-click King, Queen, and Jack powers
    await page.getByTestId('demo-power-king-btn').click();
    await page.getByTestId('demo-opponent-card-1').click();
    await page.getByTestId('demo-king-confirm-btn').click();

    await page.getByTestId('demo-power-queen-btn').click();
    await expect(miniTable).toContainText('Dame · Échanger 2 cartes');
    await page.getByTestId('demo-visitor-card-0').click();
    await page.getByTestId('demo-opponent-card-0').click();

    await page.getByTestId('demo-power-jack-btn').click();
    await expect(miniTable).toContainText('+1 tour');

    // 4. Announce "Marmotte !" -> reveals hands & computes ranking
    await page.getByTestId('demo-marmotte-btn').click();
    const results = page.getByTestId('demo-round-results');
    await expect(results).toBeVisible();
    await expect(results).toContainText('Décompte Marmotte');
    await expect(results).toContainText('#1');
    await expect(results).toContainText('#2');

    // 5. Reset curated deal
    await page.getByTestId('demo-reset-curated-btn').click();
    await expect(results).toBeHidden();
    await expect(page.getByTestId('demo-marmotte-btn')).toBeVisible();
    await expect(page.locator('[data-testid^="demo-visitor-card-"]')).toHaveCount(4);
  });

  test('zero visible STOP / Dutch / variante across public, legal, auth & 404 pages + legal & 404 contracts', async ({
    page,
  }) => {
    await hideNextPortal(page);

    const routesToCheck = [
      '/',
      '/rules',
      '/cgu',
      '/confidentialite',
      '/auth',
      '/inexistant-404',
    ];

    for (const route of routesToCheck) {
      const response = await page.goto(route);
      if (route === '/inexistant-404') {
        expect(response?.status()).toBe(404);
      } else {
        expect(response?.status(), `Expected 200 on ${route}`).toBe(200);
      }

      const title = await page.title();
      const description =
        (await page.locator('meta[name="description"]').getAttribute('content')) ?? '';
      const bodyText = await page.evaluate(() => document.body.innerText);

      for (const surface of [title, description, bodyText]) {
        expect(surface, `Found forbidden STOP on ${route}`).not.toMatch(/\bSTOP\b/);
        expect(surface, `Found forbidden Dutch on ${route}`).not.toMatch(/\bDutch\b/i);
        expect(surface, `Found forbidden variante on ${route}`).not.toMatch(/\bvariante\b/i);
      }
    }

    // Legal disclosures on /cgu & /confidentialite
    await page.goto('/cgu');
    const cguText = await page.evaluate(() => document.body.innerText);
    expect(cguText).toContain('Carte-52');
    expect(cguText).toContain('Marmotte');
    expect(cguText).toMatch(/@/);
    expect(cguText).toContain('Supabase');
    expect(cguText).toContain('auto-hébergés');

    await page.goto('/confidentialite');
    const privacyText = await page.evaluate(() => document.body.innerText);
    expect(privacyText).toContain('Carte-52');
    expect(privacyText).toContain('Marmotte');
    expect(privacyText).toMatch(/@/);
    expect(privacyText).toContain('Supabase');
    expect(privacyText).toContain('Union européenne');
    expect(privacyText).toContain('CNIL');

    // 404 return links must resolve without 4xx/5xx
    await page.goto('/inexistant-404');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const href of ['/', '/rules', '/cgu', '/confidentialite']) {
      await expect(page.locator(`main a[href="${href}"]`)).toBeVisible();
      const linkRes = await page.request.get(href);
      expect(linkRes.status()).toBeLessThan(400);
    }

    // Zero broken internal links on / and /rules
    const internalHrefs = new Set<string>();
    for (const sourcePage of ['/', '/rules']) {
      await page.goto(sourcePage);
      const hrefs = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href^="/"]')).map(
          (el) => el.getAttribute('href') || '/',
        ),
      );
      for (const href of hrefs) {
        internalHrefs.add(href);
      }
    }
    for (const href of internalHrefs) {
      const res = await page.request.get(href, { maxRedirects: 0 });
      expect(res.status(), `Broken internal link ${href}`).toBeLessThan(400);
    }
  });

  test('GDPR Cookie Consent lifecycle, zero third-party analytics/CAPTCHA, hidden on /room/*', async ({
    page,
  }) => {
    await hideNextPortal(page);

    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1:') &&
        !url.startsWith('http://localhost:') &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    await page.goto('/');

    // Zero optional consent persisted prior to user choice
    const initialConsent = await page.evaluate(() =>
      window.localStorage.getItem('carte52_cookie_consent'),
    );
    expect(initialConsent).toBeNull();

    const banner = page.getByTestId('cookie-consent-banner');
    await expect(banner).toBeVisible();

    // Reject optional cookies
    await page.getByTestId('cookie-reject-all').click();
    await expect(banner).toBeHidden();

    const rejected = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('carte52_cookie_consent') || 'null'),
    );
    expect(rejected).toMatchObject({ version: 1, necessary: true, preferences: false });

    // Reopen via footer button and accept all
    await page.getByTestId('footer-manage-cookies-btn').click();
    const modal = page.getByTestId('cookie-consent-modal');
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'Tout accepter' }).click();
    await expect(modal).toBeHidden();

    const accepted = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('carte52_cookie_consent') || 'null'),
    );
    expect(accepted).toMatchObject({ version: 1, necessary: true, preferences: true });

    // Verify zero third-party analytics/CAPTCHA requests or scripts
    const analyticsOrCaptchaPattern =
      /google-analytics|googletagmanager|analytics|plausible|mixpanel|segment|recaptcha|hcaptcha|turnstile|doubleclick/i;
    for (const url of externalRequests) {
      expect(url).not.toMatch(analyticsOrCaptchaPattern);
    }
    const thirdPartyScripts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[src]'))
        .map((s) => s.getAttribute('src') || '')
        .filter((src) => src.startsWith('http') && !src.includes('127.0.0.1') && !src.includes('localhost')),
    );
    expect(thirdPartyScripts).toEqual([]);

    // Banner must NOT appear on /room/* even without consent
    await page.evaluate(() => window.localStorage.removeItem('carte52_cookie_consent'));
    const authRes = await page.request.post('/api/test-auth', {
      data: { userId: 'e2e-cookie-room-user', username: 'CookieCheck' },
    });
    expect(authRes.status()).toBe(200);
    await page.goto('/room/TEST01');
    await expect(page.getByTestId('cookie-consent-banner')).toHaveCount(0);
  });

  test('form validation, honeypot rejection & API auth hardening', async ({
    page,
  }) => {
    await hideNextPortal(page);

    // 1. HomePlayPanel room code validation + honeypot
    await page.goto('/');
    await page.getByTestId('join-room-input').fill('AB');
    await page.getByTestId('join-room-btn').click();
    await expect(page.locator('form [role="alert"]')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.evaluate(() => {
      const hp = document.getElementById('home-join-website') as HTMLInputElement | null;
      if (hp) {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )?.set;
        setter?.call(hp, 'https://spam.example');
        hp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await page.getByTestId('join-room-input').fill('A7K9P2');
    await page.getByTestId('join-room-btn').click();
    await expect(page.locator('form [role="alert"]')).toContainText('anti-spam');
    await expect(page).toHaveURL(/\/$/);

    // 2. AuthForm email validation + honeypot
    await page.goto('/auth');
    const authAlert = page.locator('[role="alert"]:not(#__next-route-announcer__)');
    await page.locator('#auth-email').fill('bad-email');
    await page.locator('#auth-password').fill('secret123');
    await page.locator('form button[type="submit"]').click();
    await expect(authAlert).toBeVisible();

    await page.evaluate(() => {
      const hp = document.getElementById('auth-website') as HTMLInputElement | null;
      if (hp) {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )?.set;
        setter?.call(hp, 'https://bot.example');
        hp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await page.locator('#auth-email').fill('valid@exemple.fr');
    await page.locator('form button[type="submit"]').click();
    await expect(authAlert).toContainText('Requête rejetée');

    // 3. Server API checks (honeypot + ASCII control chars + unauthenticated profile)
    const authSpamRes = await page.request.post('/api/auth', {
      data: {
        mode: 'signin',
        email: 'valid@exemple.fr',
        password: 'secret123',
        website: 'spam-bot',
      },
    });
    expect(authSpamRes.status()).toBe(400);

    const authControlEmailRes = await page.request.post('/api/auth', {
      data: {
        mode: 'signin',
        email: 'valid\r\n@exemple.fr',
        password: 'secret123',
      },
    });
    expect(authControlEmailRes.status()).toBe(400);

    const authControlPassRes = await page.request.post('/api/auth', {
      data: {
        mode: 'signin',
        email: 'valid@exemple.fr',
        password: 'secret\n123',
      },
    });
    expect(authControlPassRes.status()).toBe(400);

    const unauthProfileRes = await page.request.patch('/api/profile', {
      data: { username: 'Hacker' },
    });
    expect(unauthProfileRes.status()).toBe(401);

    // 4. AuthForm input & ::placeholder WCAG AA contrast (>= 4.5:1 on #0B1410)
    await page.getByRole('button', { name: 'S’inscrire' }).click();
    const authPlaceholderViolations = await page.evaluate(() => {
      function parseRgba(color: string): [number, number, number, number] {
        const match = color.match(/rgba?\(([^)]+)\)/);
        if (!match) return [0, 0, 0, 0];
        const parts = match[1]!.split(',').map((s) => Number.parseFloat(s.trim()));
        return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
      }
      function compositeOver(
        fg: [number, number, number, number],
        bg: [number, number, number],
      ): [number, number, number] {
        const a = fg[3];
        return [
          fg[0] * a + bg[0] * (1 - a),
          fg[1] * a + bg[1] * (1 - a),
          fg[2] * a + bg[2] * (1 - a),
        ];
      }
      function luminance([r, g, b]: [number, number, number]): number {
        const toLinear = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
      }

      const issues: Array<{ id: string; ratio: number }> = [];
      for (const id of ['auth-username', 'auth-email', 'auth-password']) {
        const input = document.getElementById(id);
        if (!input) continue;
        const bgRaw = parseRgba(getComputedStyle(input).backgroundColor);
        const bg = compositeOver(bgRaw, [11, 20, 16]);
        const phRaw = parseRgba(getComputedStyle(input, '::placeholder').color);
        const ph = compositeOver(phRaw, bg);
        const l1 = luminance(ph);
        const l2 = luminance(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        if (ratio < 4.5) {
          issues.push({ id, ratio: Number(ratio.toFixed(2)) });
        }
      }
      return issues;
    });
    expect(authPlaceholderViolations).toEqual([]);
  });

  test('media alt + naturalWidth, responsive overflow (390/768/1280) & WCAG AA contrast', async ({
    page,
  }) => {
    await hideNextPortal(page);

    const viewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of ['/', '/rules', '/cgu', '/confidentialite']) {
        await page.goto(route);
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Horizontal overflow on ${route} at ${vp.width}x${vp.height}`,
        ).toBeLessThanOrEqual(overflow.innerWidth);
      }
    }

    // Media alt + loaded dimensions and WCAG AA contrast on / and /rules
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of ['/', '/rules']) {
      await page.goto(route);

      const images = await page.evaluate(() =>
        Array.from(document.querySelectorAll('img')).map((img) => ({
          src: img.currentSrc || img.getAttribute('src'),
          alt: img.getAttribute('alt') || '',
          complete: img.complete,
          naturalWidth: img.naturalWidth,
        })),
      );
      for (const img of images) {
        expect(img.alt.trim().length, `Missing alt on ${img.src}`).toBeGreaterThan(0);
        expect(img.complete, `Image not loaded: ${img.src}`).toBe(true);
        expect(img.naturalWidth, `Image zero width: ${img.src}`).toBeGreaterThan(0);
      }

      const contrastViolations = await page.evaluate(() => {
        function parseRgba(color: string): [number, number, number, number] {
          const match = color.match(/rgba?\(([^)]+)\)/);
          if (!match) return [0, 0, 0, 0];
          const parts = match[1]!.split(',').map((s) => Number.parseFloat(s.trim()));
          return [
            parts[0] ?? 0,
            parts[1] ?? 0,
            parts[2] ?? 0,
            parts[3] ?? 1,
          ];
        }

        function compositeOver(
          fg: [number, number, number, number],
          bg: [number, number, number],
        ): [number, number, number] {
          const a = fg[3];
          return [
            fg[0] * a + bg[0] * (1 - a),
            fg[1] * a + bg[1] * (1 - a),
            fg[2] * a + bg[2] * (1 - a),
          ];
        }

        function luminance([r, g, b]: [number, number, number]): number {
          const toLinear = (c: number) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
        }

        function getEffectiveBg(el: Element): [number, number, number] {
          const chain: Array<[number, number, number, number]> = [];
          let cur: Element | null = el;
          while (cur) {
            const bg = parseRgba(getComputedStyle(cur).backgroundColor);
            if (bg[3] > 0) {
              chain.unshift(bg);
            }
            cur = cur.parentElement;
          }
          let base: [number, number, number] = [11, 20, 16]; // #0B1410
          for (const layer of chain) {
            base = compositeOver(layer, base);
          }
          return base;
        }

        const violations: Array<{ text: string; ratio: number; required: number }> = [];
        const nodes = document.querySelectorAll(
          'header h1, header a, header button, main h1, main h2, main h3, main p, main a, main button, main dt, main dd, footer p, footer a, footer button',
        );

        for (const el of nodes) {
          const rect = el.getBoundingClientRect();
          if (rect.width < 4 || rect.height < 4 || rect.left < 0) continue;
          const style = getComputedStyle(el);
          if (style.visibility === 'hidden' || style.display === 'none') continue;
          const text = (el.textContent || '').trim();
          if (!text) continue;

          const fgRaw = parseRgba(style.color);
          const bg = getEffectiveBg(el);
          const fg = compositeOver(fgRaw, bg);
          const l1 = luminance(fg);
          const l2 = luminance(bg);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

          const fontSize = Number.parseFloat(style.fontSize);
          const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
          const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
          const required = isLarge ? 3.0 : 4.5;

          if (ratio < required) {
            violations.push({
              text: text.slice(0, 40),
              ratio: Number(ratio.toFixed(2)),
              required,
            });
          }
        }
        return violations;
      });

      expect(
        contrastViolations,
        `WCAG AA contrast violations on ${route}`,
      ).toEqual([]);
    }
  });
});
