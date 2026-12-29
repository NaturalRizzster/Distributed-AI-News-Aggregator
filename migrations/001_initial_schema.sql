-- 001_initial_schema.sql
-- Distributed AI News Aggregator — Initial PostgreSQL Schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enums (idempotent creation)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'article_status') THEN
    CREATE TYPE article_status AS ENUM ('PENDING_AI', 'PROCESSED', 'FAILED');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'interaction_action') THEN
    CREATE TYPE interaction_action AS ENUM ('VIEW', 'SAVE', 'DISMISS');
  END IF;
END
$$;

-- News feed sources
CREATE TABLE IF NOT EXISTS sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  url TEXT NOT NULL UNIQUE,
  category VARCHAR(100) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_fetched_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ingested and AI-enriched articles
CREATE TABLE IF NOT EXISTS articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  url TEXT NOT NULL UNIQUE,
  content_hash CHAR(64) NOT NULL UNIQUE,
  title TEXT NOT NULL,
  raw_content TEXT NOT NULL,
  summary TEXT NULL,
  category VARCHAR(100) NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  status article_status NOT NULL DEFAULT 'PENDING_AI',
  published_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Users and personalization preferences
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  preferred_categories TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- User interactions for personalization
CREATE TABLE IF NOT EXISTS user_interactions (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  action interaction_action NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common read/lookup patterns
CREATE INDEX IF NOT EXISTS idx_articles_source_id
  ON articles (source_id);

CREATE INDEX IF NOT EXISTS idx_articles_status_published
  ON articles (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_category_status_published
  ON articles (category, status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_interactions_user_created
  ON user_interactions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_interactions_article_id
  ON user_interactions (article_id);
