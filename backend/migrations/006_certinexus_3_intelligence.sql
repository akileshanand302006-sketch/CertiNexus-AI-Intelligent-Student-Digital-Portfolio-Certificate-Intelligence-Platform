-- CertiNexus AI 3.0 — Persistent Jobs, Verifiable Reports, Scoped Share Links & Audit Trail (Migration 006)
-- Idempotent PostgreSQL migration with Row Level Security policies.

ALTER TABLE public.generated_reports
  ADD COLUMN IF NOT EXISTS report_sha256 VARCHAR(64) DEFAULT '',
  ADD COLUMN IF NOT EXISTS report_version VARCHAR(32) DEFAULT '3.0.0',
  ADD COLUMN IF NOT EXISTS summary_json JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_generated_reports_sha256 ON public.generated_reports(report_sha256);

CREATE TABLE IF NOT EXISTS public.document_processing_jobs (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
  job_type VARCHAR(40) DEFAULT 'ingest_pipeline',
  status VARCHAR(40) DEFAULT 'queued',
  stage VARCHAR(64) DEFAULT 'upload_received',
  progress INTEGER DEFAULT 5,
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 3,
  error_message TEXT DEFAULT '',
  cancelled BOOLEAN DEFAULT FALSE,
  idempotency_key VARCHAR(128) DEFAULT '',
  metadata_json JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_dpj_user_id ON public.document_processing_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_dpj_cert_id ON public.document_processing_jobs(certificate_id);
CREATE INDEX IF NOT EXISTS idx_dpj_status ON public.document_processing_jobs(status);

CREATE TABLE IF NOT EXISTS public.share_links (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token VARCHAR(96) UNIQUE NOT NULL,
  title VARCHAR(200) DEFAULT 'Verified Portfolio Snapshot',
  recruiter_mode BOOLEAN DEFAULT TRUE,
  selected_certificate_ids JSONB DEFAULT '[]'::jsonb,
  hide_identity_fields BOOLEAN DEFAULT TRUE,
  is_active BOOLEAN DEFAULT TRUE,
  expires_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  view_count INTEGER DEFAULT 0,
  last_viewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_share_links_user_id ON public.share_links(user_id);
CREATE INDEX IF NOT EXISTS idx_share_links_token ON public.share_links(token);

CREATE TABLE IF NOT EXISTS public.audit_events (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(60) DEFAULT '',
  resource_id VARCHAR(120) DEFAULT '',
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_user_id ON public.audit_events(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_action ON public.audit_events(action);

-- Enable RLS cleanly
ALTER TABLE public.document_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dpj_owner_all ON public.document_processing_jobs;
CREATE POLICY dpj_owner_all ON public.document_processing_jobs
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS share_links_owner_all ON public.share_links;
CREATE POLICY share_links_owner_all ON public.share_links
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS audit_events_owner_all ON public.audit_events;
CREATE POLICY audit_events_owner_all ON public.audit_events
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
