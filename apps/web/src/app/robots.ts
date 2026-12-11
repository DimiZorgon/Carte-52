import type { MetadataRoute } from 'next';

function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    '',
  );
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/rules', '/cgu', '/confidentialite'],
        disallow: ['/room/', '/profile', '/friends', '/auth', '/api/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
