# Carte-52 — STOP (Marmotte / Variante Dutch)

Application web mobile (PWA) multijoueur temps réel pour jouer au jeu de cartes **STOP** (Marmotte / variante Dutch) de 2 à 8 joueurs, avec serveur autoritaire anti-triche Socket.IO, bots intelligents (`EASY` / `MEDIUM` / `HARD`), authentification & social Supabase, notifications Web Push VAPID, SEO public et packaging Docker/Podman.

## Architecture Monorepo

- `packages/shared` (`@carte52/shared`) : types, constantes, barème (`10 = 0 pt`), départage (`rankRoundPlayers`), stratégies de coupe (`IdenticalRankStrategy`, hook `AdditionStrategy`), générateur de paquets (`crypto.randomInt`).
- `apps/game-server` (`@carte52/game-server`) : serveur Fastify + Socket.IO autoritaire, `RoomManager`, `GameEngine`, `sanitizeStateForPlayer`, `BotBrain`, persistance Supabase (`record_match_result`) et envoi Web Push.
- `apps/web` (`@carte52/web`) : Next.js 15 App Router, React 19, Tailwind CSS v4, Framer Motion + `@use-gesture/react`, Howler.js, Serwist PWA, SEO (`/`, `/rules`, `sitemap.xml`, `robots.txt`, JSON-LD).
- `supabase/migrations/` : schéma SQL complet (`001_initial_schema.sql`, `002_protect_profile_stats_trigger.sql`).

## Commandes de développement

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Lancer en développement (`web` sur `:3000`, `game-server` sur `:4000`) :

```bash
pnpm dev
```

Tests E2E Playwright :

```bash
pnpm --filter @carte52/web test:e2e
```

---

## Liste de Configuration Manuelle Requise (Supabase, OAuth, VAPID & Reverse Proxy)

Les actions suivantes doivent être effectuées manuellement sur votre projet Supabase et votre infrastructure de déploiement :

1. **Exécuter les migrations SQL Supabase :**
   - Dans **Supabase Dashboard → SQL Editor** (ou via `supabase db push`), exécutez dans l’ordre :
     1. `supabase/migrations/001_initial_schema.sql`
     2. `supabase/migrations/002_protect_profile_stats_trigger.sql`
   - Vérifiez que les tables (`profiles`, `friendships`, `matches`, `match_participants`, `push_subscriptions`, `game_invites`), la vue `friend_head_to_head`, les politiques RLS et le trigger `protect_profile_stats` sont actifs.

2. **Activer Google OAuth :**
   - Dans **Supabase Dashboard → Authentication → Providers → Google**, activez le fournisseur et renseignez votre **Client ID** et **Client Secret** depuis Google Cloud Console.

3. **Configurer les URLs de redirection `/auth/callback` :**
   - Dans **Supabase Dashboard → Authentication → URL Configuration** :
     - **Site URL** : `http://localhost:3000` (local) ou `https://votre-domaine.tld` (prod).
     - **Redirect URLs** : ajoutez `http://localhost:3000/auth/callback` et `https://votre-domaine.tld/auth/callback`.

4. **Générer et renseigner les clés Web Push VAPID :**
   ```bash
   npx web-push generate-vapid-keys
   ```
   - Renseignez dans `.env` / `.env.local` :
     - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
     - `VAPID_PRIVATE_KEY`
     - `VAPID_SUBJECT=mailto:admin@votre-domaine.tld`

5. **Configurer `SUPABASE_SERVICE_ROLE_KEY` côté serveur uniquement :**
   - Renseignez `SUPABASE_SERVICE_ROLE_KEY` dans l’environnement de `apps/game-server` et des routes API serveur de `apps/web` (`/api/push/notify`).
   - Ne préfixez **jamais** cette clé avec `NEXT_PUBLIC_`.

6. **Configurer le Reverse Proxy HTTPS/WSS en production (Caddy / Nginx / Traefik) :**
   - `/` → `http://web:3000`
   - `/socket.io/*` → `http://game-server:4000` avec en-têtes WebSocket `Upgrade` et `Connection: upgrade`
   - Exemple Nginx :
     ```nginx
     location /socket.io/ {
       proxy_pass http://game-server:4000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
     }

     location / {
       proxy_pass http://web:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
     ```
   - Assurez-vous que `NEXT_PUBLIC_GAME_SERVER_URL`, `NEXT_PUBLIC_APP_URL` et `CORS_ORIGIN` pointent vers votre URL HTTPS publique (`https://votre-domaine.tld`).

## Déploiement Docker / Podman Compose

```bash
cp .env.example .env
# Renseigner les variables dans .env
docker compose up --build -d
```
