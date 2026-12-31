# Guide de déploiement réel Cloudflare Workers (spécial Android, sans PC)

## Contenu de ce dossier autonome
- `worker.mjs` : Worker Cloudflare compilé (moteur pédagogique complet + bibliothèque publiée de 15 fiches / 5 domaines + vérification Firebase RS256 + quota invité 20/jour + passerelle Gemini SSE + CORS jokers + garde anti-boucle).
- `site/` : Frontend React + PWA déjà compilé (`index.html`, `manifest.webmanifest`, `sw.js`, icônes PWA, `assets/`).
- `wrangler.toml` : Configuration Cloudflare Workers avec `run_worker_first = ["/api/*"]`.

## Pourquoi le tableau de bord Cloudflare seul ne suffit pas
Cloudflare ne permet pas d'importer en un seul glisser-déposer un dossier contenant à la fois un script Worker (`worker.mjs`) et ses fichiers statiques (`site/`). Le bouton d'upload statique du tableau de bord crée uniquement une version **Assets-Only** (`Workers: 0`), ce qui désactive les onglets *Variables et Secrets* et *Liaisons*.

Pour activer réellement le Worker **et** les ressources statiques depuis Android :

---

### Option 1 (100 % navigateur Android — Recommandée) : GitHub + Workers Builds
1. Synchronisez ce projet sur un dépôt **GitHub**.
2. Sur Android Chrome, ouvrez `https://dash.cloudflare.com/` → **Workers & Pages** → **`2i-ai-student`**.
3. Ouvrez **Settings** → **Builds** → connectez votre dépôt GitHub :
   - **Build command** : `npm run build`
   - **Deploy command** : `npx wrangler deploy`
   - **Production branch** : `main`
4. Lancez le déploiement : Cloudflare lit automatiquement `wrangler.toml` à la racine du dépôt, compile `workers/chat-worker.ts` et attache `./dist`.
5. Une fois déployé, `Workers` passe à **1** et **Variables and Secrets** devient actif.
6. Ouvrez **Settings** → **Variables and Secrets** → **Add** → type **Secret** :
   - **Name** : `GEMINI_API_KEY`
   - **Value** : *(votre vraie clé Google Gemini API)*
   - Cliquez sur **Deploy**.

---

### Option 2 (Sans PC avec Wrangler dans le navigateur) : Google Cloud Shell ou GitHub Codespaces
1. Dans Chrome sur Android, ouvrez `https://shell.cloud.google.com/` (terminal Linux gratuit dans le navigateur, ou un **GitHub Codespace** sur votre dépôt).
2. Importez ou clonez le projet, puis placez-vous dans `cloudflare-deploy/` :
   ```bash
   cd cloudflare-deploy
   ```
   *(Aucun `npm install` ni `npm run build` n'est nécessaire ici : `worker.mjs` et `site/` sont déjà compilés.)*
3. Authentifiez-vous à Cloudflare (créez d'abord un token API dans Cloudflare Dashboard → My Profile → API Tokens → modèle **Edit Cloudflare Workers** si la redirection navigateur échoue sur mobile) :
   ```bash
   npx wrangler login
   # ou avec un token API :
   # export CLOUDFLARE_API_TOKEN="votre_token_api"
   ```
4. Publiez d'abord le Worker complet (script + ressources statiques) :
   ```bash
   npx wrangler deploy
   ```
5. Enregistrez la clé secrète Gemini :
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```
   *(Collez votre vraie clé Google Gemini API puis validez.)*

---

### Vérifications après publication réelle
1. `https://2i-ai-student.tanetyf.workers.dev/api/health` → doit renvoyer `"ok": true`, `"service": "2i-ai-student-worker"`, `"aiConfigured": true`, `"publishedItemsCount": 15`.
2. `https://2i-ai-student.tanetyf.workers.dev/api/chat/quota` → doit renvoyer `"limit": 20` et `"remaining": 20` (ou votre solde restant).
3. Posez *« C'est quoi la banque ? »* dans l'application → réponse en streaming avec source pédagogique officielle.
