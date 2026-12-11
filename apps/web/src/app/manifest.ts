import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Carte-52 — Marmotte',
    short_name: 'Marmotte',
    description:
      'Jouez au jeu de cartes Marmotte en ligne entre amis ou contre des adversaires automatisés.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0B1410',
    theme_color: '#0F3122',
    lang: 'fr',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
