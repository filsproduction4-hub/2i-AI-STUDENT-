-- Extension SQL Étape 3 préparée pour une future migration vers Cloudflare D1
-- ÉTAT ACTUEL : NON EXÉCUTÉ / NON CONNECTÉ (le backend provisoire utilise server/data/2i-store.json)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin_principal', 'enseignant')),
  password_hash TEXT NOT NULL,
  domain_ids_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  bio TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Colonnes additionnelles recommandées pour knowledge_items (Étape 3) :
--   importance TEXT
--   advantages_json TEXT
--   disadvantages_json TEXT
--   workflow_stage TEXT CHECK (workflow_stage IN ('brouillon','soumis','en_cours','valide','rejete','archive'))
--   rejection_reason TEXT
--   author_id TEXT
--   parent_version_id TEXT
--   validated_by TEXT
--   validated_at TEXT

CREATE TABLE IF NOT EXISTS formulas (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain_id TEXT NOT NULL,
  definition TEXT NOT NULL,
  latex TEXT NOT NULL,
  variables_json TEXT NOT NULL DEFAULT '[]',
  conditions TEXT NOT NULL DEFAULT '',
  numeric_example TEXT NOT NULL DEFAULT '',
  interpretation TEXT NOT NULL DEFAULT '',
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('brouillon', 'en_attente', 'valide', 'archive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (domain_id) REFERENCES domains(id),
  FOREIGN KEY (author_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS imported_documents (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'docx', 'pptx', 'txt')),
  size_bytes INTEGER NOT NULL,
  domain_id TEXT NOT NULL,
  chapter TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  r2_object_key TEXT,
  extraction_status TEXT NOT NULL CHECK (extraction_status IN ('extrait', 'partiel', 'erreur')),
  extracted_text_preview TEXT NOT NULL,
  proposed_concepts_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (domain_id) REFERENCES domains(id),
  FOREIGN KEY (author_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS learning_requests (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  normalized_question TEXT NOT NULL UNIQUE,
  domain_id TEXT,
  domain_name TEXT,
  similar_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('ouverte', 'en_cours', 'traitee', 'ignoree')),
  linked_knowledge_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  target_label TEXT,
  details TEXT,
  rejection_reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_learning_status ON learning_requests(status, similar_count DESC);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
