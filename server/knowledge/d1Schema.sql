-- Schéma SQL préparé pour une future migration vers Cloudflare D1
-- ÉTAT ACTUEL : NON EXÉCUTÉ / NON CONNECTÉ (référence d'architecture pour l'étape de migration)

CREATE TABLE IF NOT EXISTS domains (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subdomains (
  id TEXT PRIMARY KEY,
  domain_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (domain_id) REFERENCES domains(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_items (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  domain_id TEXT NOT NULL,
  subdomain_id TEXT NOT NULL,
  chapter TEXT NOT NULL,
  definition TEXT NOT NULL,
  detailed_explanation TEXT NOT NULL,
  applications_json TEXT NOT NULL DEFAULT '[]',
  corrections_json TEXT NOT NULL DEFAULT '[]',
  synonyms_json TEXT NOT NULL DEFAULT '[]',
  technical_terms_json TEXT NOT NULL DEFAULT '[]',
  missing_coverage_json TEXT NOT NULL DEFAULT '[]',
  author TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('brouillon', 'en_attente', 'valide', 'archive')),
  version INTEGER NOT NULL DEFAULT 1,
  is_test_data INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (domain_id) REFERENCES domains(id),
  FOREIGN KEY (subdomain_id) REFERENCES subdomains(id)
);

CREATE TABLE IF NOT EXISTS knowledge_formulas (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  label TEXT NOT NULL,
  latex TEXT NOT NULL,
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_variables (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  meaning TEXT NOT NULL,
  unit TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_examples (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  title TEXT NOT NULL,
  scenario TEXT NOT NULL,
  solution TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_exercises (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  statement TEXT NOT NULL,
  solution TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_sources (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  title TEXT NOT NULL,
  reference TEXT NOT NULL,
  kind TEXT NOT NULL,
  url TEXT,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_relations (
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_type TEXT NOT NULL DEFAULT 'related',
  PRIMARY KEY (source_id, target_id),
  FOREIGN KEY (source_id) REFERENCES knowledge_items(id) ON DELETE CASCADE,
  FOREIGN KEY (target_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

-- Références vers futurs documents pédagogiques stockés sur Cloudflare R2
CREATE TABLE IF NOT EXISTS knowledge_documents_r2 (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  r2_object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_at TEXT NOT NULL,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

-- Métadonnées d'indexation vers futur index vectoriel Cloudflare Vectorize
CREATE TABLE IF NOT EXISTS knowledge_embeddings_meta (
  knowledge_id TEXT PRIMARY KEY,
  vector_id TEXT NOT NULL UNIQUE,
  embedding_model TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  indexed_at TEXT NOT NULL,
  FOREIGN KEY (knowledge_id) REFERENCES knowledge_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_knowledge_domain_status
  ON knowledge_items(domain_id, subdomain_id, status);

CREATE INDEX IF NOT EXISTS idx_knowledge_status
  ON knowledge_items(status);
