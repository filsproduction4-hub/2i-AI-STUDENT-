# Guide de déploiement réel Cloudflare Workers (spécial Android, sans PC)

## Contenu de ce dossier autonome
- `worker.mjs` : Worker Cloudflare compilé (`workers/chat-worker.ts`, 0 import `node:*`) avec moteur pédagogique complet, bibliothèque publiée (15 fiches / 5 domaines), vérification Firebase RS256, quota invité 20/jour, passerelle Gemini SSE, CORS jokers, `hasEconomicNewsKv` dans `/api/health` et sonde admin `POST /api/economic-news/kv-test`.
- `site/` : Frontend React + PWA compilé et synchronisé avec `dist/` (`index.html`, `manifest.webmanifest`, `sw.js`, icônes PWA, `assets/`).
- `wrangler.toml` : Configuration Cloudflare Workers avec `run_worker_first = ["/api/*"]` et binding `ECONOMIC_NEWS_KV` (`ed71fdaf2bd24b30bf13cfe630653333`).

## Pourquoi `/api/*` renvoie actuellement du HTML (GET) ou HTTP 405 (POST)
Le domaine `2i-ai-student.tanetyf.workers.dev` exécute actuellement un déploiement **Assets-Only** (fichiers statiques seuls, `Workers: 0`). Le mode SPA réécrit donc `GET /api/*` vers `index.html` et refuse les `POST /api/*` (`HTTP 405`).
Dès que le Worker est réellement déployé via `wrangler.toml` (`run_worker_first = ["/api/*"]`), toutes les routes `/api/*` passent en priorité par `workers/chat-worker.ts`.

---

### Option 1 (100 % navigateur Android — Recommandée) : GitHub + Workers Builds
1. Synchronisez le projet sur votre dépôt GitHub (`filsproduction4-hub/2i-AI-STUDENT`, branche `main`).
2. Sur Android Chrome, ouvrez `https://dash.cloudflare.com/` → **Workers & Pages** → **`2i-ai-student`**.
3. Ouvrez **Settings** → **Builds** → connectez votre dépôt GitHub :
   - **Build command** : `npm run build`
   - **Deploy command** : `npx wrangler deploy`
   - **Production branch** : `main`
4. Lancez le déploiement (Cloudflare lit automatiquement `wrangler.toml` à la racine, qui contient `run_worker_first = ["/api/*"]` et le binding `ECONOMIC_NEWS_KV`).
5. Une fois déployé, vérifiez dans **Settings → Bindings** que **`ECONOMIC_NEWS_KV`** est bien rattaché au namespace `ECONOMIC_NEWS_KV` (`ed71fdaf2bd24b30bf13cfe630653333`).
6. Vérifiez dans **Settings → Variables and Secrets** que le secret **`GEMINI_API_KEY`** est bien ajouté (type **Secret**, ne jamais partager la clé dans le chat).

---

### Option 2 (Sans PC avec Wrangler dans le navigateur) : Google Cloud Shell ou GitHub Codespaces
1. Dans Chrome sur Android, ouvrez `https://shell.cloud.google.com/` (ou un GitHub Codespace).
2. Importez ou clonez le projet, puis placez-vous dans `cloudflare-deploy/` :
   ```bash
   cd cloudflare-deploy
   ```
   *(Aucun `npm install` ni `npm run build` n'est requis ici : `worker.mjs` et `site/` sont déjà prêts.)*
3. Authentifiez-vous à Cloudflare (ne partagez jamais votre token API dans le chat) :
   ```bash
   npx wrangler login
   ```
   *(Ou utilisez votre token localement avec `export CLOUDFLARE_API_TOKEN="..."` — modèle **Edit Cloudflare Workers**.)*
4. Déployez le Worker complet + ressources statiques + binding `ECONOMIC_NEWS_KV` :
   ```bash
   npx wrangler deploy
   ```
5. Si `GEMINI_API_KEY` n'est pas encore configurée sur ce Worker :
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```

---

### Vérifications réelles après déploiement (avant de lancer la collecte Phase 3)
1. Ouvrez `https://2i-ai-student.tanetyf.workers.dev/api/health` dans votre navigateur.
   Résultat attendu : **JSON** (`content-type: application/json`), et NON une page HTML :
   - `"ok": true`
   - `"service": "2i-ai-student-worker"`
   - `"aiConfigured": true`
   - `"hasEconomicNewsKv": true`
2. Ouvrez `https://2i-ai-student.tanetyf.workers.dev/api/chat/quota` → doit retourner du **JSON** (`"limit": 20`).
3. Test réel d'écriture/lecture/vérification/suppression dans Cloudflare KV :
   - **Depuis CLI (Cloud Shell / Codespaces)** :
     ```bash
     npx wrangler kv key put --binding=ECONOMIC_NEWS_KV ECONOMIC_NEWS_KV_PROBE "ok" --ttl=60 --remote
     npx wrangler kv key get --binding=ECONOMIC_NEWS_KV ECONOMIC_NEWS_KV_PROBE --remote
     npx wrangler kv key delete --binding=ECONOMIC_NEWS_KV ECONOMIC_NEWS_KV_PROBE --remote
     ```
   - **Ou via l'endpoint admin du Worker** : `POST https://2i-ai-student.tanetyf.workers.dev/api/economic-news/kv-test` avec `Authorization: Bearer <VOTRE_ID_TOKEN_FIREBASE_ADMIN>` → doit retourner HTTP `200`, `"ok": true` et `steps: { write: true, read: true, verify: true, delete: true }`.
