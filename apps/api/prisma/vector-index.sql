-- Optional capability. Apply after Prisma migrations with a role allowed
-- to install pgvector. Application tables stay in their existing schema.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;
CREATE SCHEMA IF NOT EXISTS job_search;

CREATE TABLE IF NOT EXISTS job_search.embeddings (
    job_id uuid PRIMARY KEY REFERENCES public.campus_jobs(id) ON DELETE CASCADE,
    revision char(64) NOT NULL,
    model varchar(140) NOT NULL,
    embedding public.vector(768),
    attempts int NOT NULL DEFAULT 0,
    next_attempt timestamptz NOT NULL DEFAULT now(),
    lease_until timestamptz,
    lease_token uuid,
    completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS job_embedding_work_idx ON job_search.embeddings (model, next_attempt, job_id)
WHERE embedding IS NULL;

-- Rank exact distances after the candidate's visibility and filters are resolved.
-- A global approximate nearest-neighbor index can lose eligible campus rows when
-- filtering after retrieval, so it is intentionally omitted in this first rollout.
