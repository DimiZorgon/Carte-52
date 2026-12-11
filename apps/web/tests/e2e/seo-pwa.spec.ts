import { expect, test } from '@playwright/test';

test.describe('SEO, Metadata, PWA & Indexing Policy', () => {
  test('public / page renders SEO metadata, OpenGraph, Twitter Cards & WebApplication/Game JSON-LD', async ({
    page,
  }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    const title = await page.title();
    expect(title.trim().length).toBeGreaterThan(10);
    expect(title).toContain('Carte-52');
    expect(title).toContain('Marmotte');
    expect(title).not.toMatch(/\bSTOP\b/);

    const description = await page
      .locator('meta[name="description"]')
      .getAttribute('content');
    expect(description?.trim().length).toBeGreaterThan(20);

    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute('href');
    expect(canonical).toBeTruthy();
    expect(canonical).toMatch(/^https?:\/\/.+/);

    const ogTags = page.locator('meta[property^="og:"]');
    expect(await ogTags.count()).toBeGreaterThanOrEqual(4);
    expect(
      await page.locator('meta[property="og:title"]').getAttribute('content'),
    ).toBeTruthy();
    expect(
      await page
        .locator('meta[property="og:description"]')
        .getAttribute('content'),
    ).toBeTruthy();

    const twitterTags = page.locator('meta[name^="twitter:"]');
    expect(await twitterTags.count()).toBeGreaterThanOrEqual(3);
    expect(
      await page.locator('meta[name="twitter:card"]').getAttribute('content'),
    ).toBeTruthy();
    const twitterImage = await page
      .locator('meta[name="twitter:image"]')
      .getAttribute('content');
    expect(twitterImage).toContain('/og-carte52.png');
    const ogImage = await page
      .locator('meta[property="og:image"]')
      .getAttribute('content');
    expect(ogImage).toContain('/og-carte52.png');

    const ogImgRes = await page.request.get('/og-carte52.png');
    expect(ogImgRes.status()).toBe(200);
    expect(ogImgRes.headers()['content-type']).toContain('image/png');

    const jsonLdRaw = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    expect(jsonLdRaw.length).toBeGreaterThanOrEqual(1);

    const parsed = jsonLdRaw.map((raw) => JSON.parse(raw) as Record<string, unknown>);
    const webApp = parsed.find((item) => item['@type'] === 'WebApplication');
    expect(webApp).toBeDefined();
    expect((webApp?.game as Record<string, unknown>)?.['@type']).toBe('Game');
  });

  test('public /rules page renders SEO metadata & HowTo + FAQPage JSON-LD', async ({
    page,
  }) => {
    const response = await page.goto('/rules');
    expect(response?.status()).toBe(200);

    const title = await page.title();
    expect(title.trim().length).toBeGreaterThan(10);
    expect(title).toContain('Règles');
    expect(title).toContain('Marmotte');
    expect(title).not.toMatch(/\bSTOP\b/);

    const description = await page
      .locator('meta[name="description"]')
      .getAttribute('content');
    expect(description?.trim().length).toBeGreaterThan(20);

    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute('href');
    expect(canonical).toBeTruthy();
    expect(canonical).toMatch(/\/rules$/);

    expect(
      await page.locator('meta[property^="og:"]').count(),
    ).toBeGreaterThanOrEqual(4);
    expect(
      await page.locator('meta[name^="twitter:"]').count(),
    ).toBeGreaterThanOrEqual(3);

    const jsonLdRaw = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    expect(jsonLdRaw.length).toBeGreaterThanOrEqual(2);

    const parsed = jsonLdRaw.map((raw) => JSON.parse(raw) as Record<string, unknown>);
    const howTo = parsed.find((item) => item['@type'] === 'HowTo');
    const faq = parsed.find((item) => item['@type'] === 'FAQPage');
    expect(howTo).toBeDefined();
    expect(Array.isArray(howTo?.step)).toBe(true);
    expect(faq).toBeDefined();
    expect(Array.isArray(faq?.mainEntity)).toBe(true);
  });

  test('/cgu and /confidentialite pages render unique SEO metadata & canonical', async ({
    page,
  }) => {
    const seenTitles = new Set<string>();
    for (const route of ['/cgu', '/confidentialite']) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      const title = (await page.title()).trim();
      expect(title.length).toBeGreaterThan(10);
      expect(title).toContain('Carte-52');
      expect(title).not.toMatch(/\bSTOP\b/);
      expect(seenTitles.has(title)).toBe(false);
      seenTitles.add(title);

      const description = await page
        .locator('meta[name="description"]')
        .getAttribute('content');
      expect(description?.trim().length).toBeGreaterThan(20);

      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute('href');
      expect(canonical).toMatch(new RegExp(`${route}$`));
    }
  });

  test('/robots.txt, /sitemap.xml, /manifest.webmanifest, multi-format icons and /sw.js are valid', async ({
    request,
  }) => {
    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain('Allow: /');
    expect(robotsTxt).toContain('Allow: /rules');
    expect(robotsTxt).toContain('Allow: /cgu');
    expect(robotsTxt).toContain('Allow: /confidentialite');
    expect(robotsTxt).toContain('Disallow: /room/');
    expect(robotsTxt).toContain('Disallow: /profile');
    expect(robotsTxt).toContain('Disallow: /friends');
    expect(robotsTxt).toContain('Disallow: /auth');
    expect(robotsTxt).toContain('Sitemap:');
    expect(robotsTxt).toContain('/sitemap.xml');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('<urlset');
    expect(sitemapXml).toContain('/rules</loc>');
    expect(sitemapXml).toContain('/cgu</loc>');
    expect(sitemapXml).toContain('/confidentialite</loc>');

    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      display?: string;
      name?: string;
      short_name?: string;
      icons?: Array<{ src: string; sizes?: string; type?: string }>;
    };
    expect(manifest.display).toBe('standalone');
    expect(manifest.name).toContain('Carte-52');
    expect(manifest.name).toContain('Marmotte');
    expect(manifest.short_name).toBe('Marmotte');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons!.length).toBeGreaterThanOrEqual(2);

    for (const icon of manifest.icons!) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status()).toBe(200);
    }

    for (const assetPath of [
      '/favicon.ico',
      '/icons/favicon-16x16.png',
      '/icons/favicon-32x32.png',
      '/icons/apple-touch-icon.png',
      '/icons/icon-192.webp',
      '/icons/icon-512.webp',
      '/icons/icon-192.avif',
      '/icons/icon-512.avif',
      '/og-carte52.png',
    ]) {
      const res = await request.get(assetPath);
      expect(res.status(), `Expected 200 for ${assetPath}`).toBe(200);
    }

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const swBody = await swRes.text();
    expect(swBody.trim().length).toBeGreaterThan(100);
  });

  test('private routes emit X-Robots-Tag: noindex, nofollow on redirects and authenticated responses + meta robots', async ({
    page,
    request,
  }) => {
    // 1. Unauthenticated redirects must carry X-Robots-Tag: noindex, nofollow
    for (const path of ['/room/TEST01', '/profile', '/friends']) {
      const redirectRes = await request.get(path, { maxRedirects: 0 });
      expect(redirectRes.status()).toBe(307);
      expect(redirectRes.headers()['x-robots-tag']).toBe('noindex, nofollow');
    }

    // 2. /auth renders 200 with header + meta tag
    const authRes = await page.goto('/auth');
    expect(authRes?.status()).toBe(200);
    expect(authRes?.headers()['x-robots-tag']).toBe('noindex, nofollow');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );

    // 3. Authenticate via test-auth and verify /profile, /friends, /room/TEST01
    const loginRes = await page.request.post('/api/test-auth', {
      data: {
        userId: 'e2e-seo-user-1',
        username: 'SeoTester',
      },
    });
    expect(loginRes.status()).toBe(200);

    for (const path of ['/profile', '/friends', '/room/TEST01']) {
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      expect(res?.headers()['x-robots-tag']).toBe('noindex, nofollow');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex, nofollow',
      );
    }
  });
});
