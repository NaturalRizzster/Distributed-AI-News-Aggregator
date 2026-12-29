# SPEC.md — Distributed AI News Aggregator (Source of Truth)

**Stack:** Node.js, Express.js, PostgreSQL, RabbitMQ, Redis, Jest

## 1. Core Architecture & Boundaries

All backend code follows a strict layered separation: `routes/` -> `controllers/` -> `services/` -> `repositories/` (plus `workers/` for async queue consumers).

* **Primary API (`api`):** Stateless Express.js REST server. Never runs AI inference or RSS scraping synchronously.
* **Ingestion Producer (`producer`):** Scheduled job/service that polls news sources and publishes raw article events to RabbitMQ.
* **Async Workers (`workers`):** Decoupled Node.js consumer processes for deduplication, AI summarization/classification, and personalization scoring.
* **Storage & Infra:** PostgreSQL (source of truth), RabbitMQ (event bus), Redis (multi-layer cache + rate/dedup locks).

## 2. Folder Structure

```text
src/
├── api/
│   ├── routes/                  # Express route definitions only
│   ├── controllers/             # Request parsing, validation, HTTP responses
│   ├── services/                # Business logic, cache-aside orchestration
│   └── repositories/            # Parameterized PostgreSQL queries (no business logic)
├── workers/
│   ├── ingestion.worker.js      # Consumes raw feed jobs, deduplicates, stores
│   └── ai-pipeline.worker.js    # Consumes stored articles, summarizes & classifies
├── queues/
│   ├── connection.js            # RabbitMQ channel/reconnect wrapper
│   ├── topology.js              # Exchanges, queues, DLQ declarations
│   └── publisher.js             # Typed message producer helpers
├── cache/
│   └── redis.client.js          # Redis connection & L1/L2/L3 cache key helpers
├── lib/
│   ├── ai.client.js             # Isolated LLM/summarizer adapter (mockable for Jest)
│   └── errors.js                # Standard AppError classes
├── config/
│   └── env.js                   # Validated environment config
└── app.js                       # Express app factory (exported without .listen() for Jest)
tests/
├── unit/                        # Transformers, deduplicator, cache helpers, AI adapter
└── integration/                 # Queue producer->consumer flows, REST API + DB + Redis
```

## 3. PostgreSQL Schema Contracts

* **`sources`**: `id (UUID PK)`, `name`, `url (UNIQUE)`, `category`, `is_active (BOOL)`, `last_fetched_at`
* **`articles`**:
  * `id (UUID PK)`, `source_id (FK)`, `url (UNIQUE)`, `content_hash (CHAR(64) UNIQUE)`
  * `title`, `raw_content`, `summary (TEXT NULL)`, `category (VARCHAR NULL)`, `tags (TEXT[] DEFAULT '{}')`
  * `status (ENUM: 'PENDING_AI', 'PROCESSED', 'FAILED')`, `published_at`, `created_at`
* **`users`**: `id (UUID PK)`, `email (UNIQUE)`, `preferred_categories (TEXT[])`, `created_at`
* **`user_interactions`**: `user_id (FK)`, `article_id (FK)`, `action (ENUM: 'VIEW', 'SAVE', 'DISMISS')`, `created_at`

## 4. RabbitMQ Topology & Message Contracts

Direct exchange `news.exchange` with Dead Letter Exchange `news.dlx` (max 3 retries before routing to `.dlq`):

| Queue | Routing Key | Producer | Consumer | Payload Contract |
| :--- | :--- | :--- | :--- | :--- |
| `feed.raw` | `feed.raw` | Ingestion Job | `ingestion.worker` | `{ sourceId, url, title, rawContent, publishedAt }` |
| `article.ai` | `article.ai` | `ingestion.worker` | `ai-pipeline.worker` | `{ articleId, title, rawContent }` |
| `article.ai.dlq` | `article.ai.dlq` | Dead-letter | Manual / alert | Original payload + `{ errorReason, failedAt }` |

## 5. Multi-Layer Redis Caching Strategy

All keys use versioned prefixes to prevent collisions:

* **Layer 1 (Trending Feeds):** `feed:trending:v1:{category|all}:{page}` — TTL: `60s`. Served directly on `GET /api/v1/feed/trending`.
* **Layer 2 (Article Detail):** `article:v1:{articleId}` — TTL: `15m`. Invalidated on status update to `PROCESSED`.
* **Layer 3 (Personalized Feed):** `feed:user:v1:{userId}:{page}` — TTL: `5m`. Invalidated when user updates preferences or logs interactions.
* **Deduplication Guard:** `dedup:hash:v1:{contentHash}` — `SET NX EX 86400` before hitting PostgreSQL `INSERT`.
* **Fallback Rule:** If Redis is unreachable, log a warning and fall through to PostgreSQL without crashing the API.

## 6. REST API Contracts (`/api/v1`)

* `GET /health` -> `{ status, postgres, redis, rabbitmq }`
* `GET /feed/trending?category=&page=1&limit=20` -> Cache-first (`L1`) list of `PROCESSED` articles.
* `GET /feed/personalized?page=1&limit=20` -> Ranked by `users.preferred_categories` (`L3` cache).
* `GET /articles/:id` -> Single article (`L2` cache).
* `POST /sources` -> Admin endpoint to register a feed source.
* `POST /ingest/trigger` -> Enqueues fetch jobs to `feed.raw`, returns `202 Accepted` immediately.

## 7. Non-Negotiable Agent Rules

1. Never block Express routes with external HTTP scraping or AI API calls.
2. Always use `content_hash` (SHA-256 of normalized title + URL) for deduplication before DB writes.
3. Every RabbitMQ consumer must explicitly `ack` on success and `nack(..., false, false)` to DLQ after retry exhaustion.
4. Keep `ai.client.js` strictly swappable via environment flag (`AI_PROVIDER=mock|openai|gemini`) so Jest tests run deterministically with zero API cost.
5. Do not invent new response envelopes. Standardize on `{ data, meta, error }`.

## 8. Vertical Slice Roadmap (Build in Order)

* **Slice 1 (Skeleton & Infra):** `docker-compose.yml` (Postgres, RabbitMQ, Redis), schema migrations, `/health` endpoint.
* **Slice 2 (Async Ingestion):** `POST /ingest/trigger` -> `feed.raw` -> `ingestion.worker` deduplication -> DB insert (`PENDING_AI`).
* **Slice 3 (AI Worker):** `article.ai` -> `ai-pipeline.worker` (mock adapter first) -> update to `PROCESSED` + summary/category.
* **Slice 4 (Cached Feeds & Benchmark):** `GET /feed/trending` with Redis L1/L2 + simple load script (e.g., `autocannon`) to record real before/after latency numbers.
* **Slice 5 (Jest Suite):** Unit tests for dedup/transformers + integration tests for queue producer/consumer and DLQ error handling.