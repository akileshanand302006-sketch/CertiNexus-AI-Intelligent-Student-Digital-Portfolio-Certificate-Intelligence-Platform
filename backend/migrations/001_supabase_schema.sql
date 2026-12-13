-- CertiNexus AI — Supabase PostgreSQL Relational Schema (Migration 001)
-- Normalized schema preserving 100% of existing SQLite/MongoDB fields plus relational tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Trigger helper for automatic updated_at maintenance
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- 1. Users & Profiles (1:1 aligned with auth.users.id where Supabase Auth is provisioned)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    email TEXT UNIQUE NOT NULL,
    username TEXT UNIQUE NOT NULL,
    hashed_password TEXT NOT NULL DEFAULT '',
    full_name TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    institution TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    graduation_year TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'student',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    portfolio_public BOOLEAN NOT NULL DEFAULT TRUE,
    portfolio_theme TEXT NOT NULL DEFAULT 'obsidian',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);
CREATE INDEX IF NOT EXISTS idx_users_username ON public.users (username);
CREATE INDEX IF NOT EXISTS idx_users_auth_user_id ON public.users (auth_user_id);

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Certificates & Documents
CREATE TABLE IF NOT EXISTS public.certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    original_filename TEXT NOT NULL DEFAULT '',
    file_path TEXT NOT NULL DEFAULT '',
    storage_bucket TEXT NOT NULL DEFAULT 'student-documents',
    storage_path TEXT NOT NULL DEFAULT '',
    file_type TEXT NOT NULL DEFAULT '',
    file_size BIGINT NOT NULL DEFAULT 0,
    file_sha256 TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    recipient_name TEXT NOT NULL DEFAULT '',
    organization TEXT NOT NULL DEFAULT '',
    institution TEXT NOT NULL DEFAULT '',
    event TEXT NOT NULL DEFAULT '',
    issue_date TEXT NOT NULL DEFAULT '',
    duration TEXT NOT NULL DEFAULT '',
    certificate_id_extracted TEXT NOT NULL DEFAULT '',
    achievement_level TEXT NOT NULL DEFAULT '',
    ai_summary TEXT NOT NULL DEFAULT '',
    document_type TEXT NOT NULL DEFAULT 'certificate',
    category TEXT NOT NULL DEFAULT 'Unclassified',
    ai_category TEXT NOT NULL DEFAULT '',
    ai_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ai_confidence_level TEXT NOT NULL DEFAULT 'medium',
    ai_important_terms JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending',
    is_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    is_correction BOOLEAN NOT NULL DEFAULT FALSE,
    raw_ocr_text TEXT NOT NULL DEFAULT '',
    clean_text TEXT NOT NULL DEFAULT '',
    extracted_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    model_version TEXT NOT NULL DEFAULT '1.0.0',
    processing_time_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ocr_engine TEXT NOT NULL DEFAULT '',
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    ocr_regions JSONB NOT NULL DEFAULT '[]'::jsonb,
    extraction_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    explanation_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    duplicate_hash TEXT NOT NULL DEFAULT '',
    quality_score JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_certificates_user_id ON public.certificates (user_id);
CREATE INDEX IF NOT EXISTS idx_certificates_user_created ON public.certificates (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_certificates_category ON public.certificates (category);
CREATE INDEX IF NOT EXISTS idx_certificates_document_type ON public.certificates (document_type);
CREATE INDEX IF NOT EXISTS idx_certificates_status ON public.certificates (status);
CREATE INDEX IF NOT EXISTS idx_certificates_duplicate_hash ON public.certificates (duplicate_hash);
CREATE INDEX IF NOT EXISTS idx_certificates_storage_path ON public.certificates (storage_bucket, storage_path);

DROP TRIGGER IF EXISTS trg_certificates_updated_at ON public.certificates;
CREATE TRIGGER trg_certificates_updated_at
    BEFORE UPDATE ON public.certificates
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. OCR Regions (Normalized layout/bounding-box spans per certificate)
CREATE TABLE IF NOT EXISTS public.ocr_regions (
    id SERIAL PRIMARY KEY,
    certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
    text TEXT NOT NULL DEFAULT '',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    bbox JSONB NOT NULL DEFAULT '[]'::jsonb,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ocr_regions_certificate_id ON public.ocr_regions (certificate_id, order_index);

-- 4. Extracted Entities (Normalized NER & schema entities per certificate)
CREATE TABLE IF NOT EXISTS public.extracted_entities (
    id SERIAL PRIMARY KEY,
    certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL DEFAULT '',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    source TEXT NOT NULL DEFAULT 'regex',
    start_char INTEGER NOT NULL DEFAULT 0,
    end_char INTEGER NOT NULL DEFAULT 0,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extracted_entities_certificate_id ON public.extracted_entities (certificate_id);
CREATE INDEX IF NOT EXISTS idx_extracted_entities_type ON public.extracted_entities (entity_type);

-- 5. Student Skills (Normalized per-user skill aggregation)
CREATE TABLE IF NOT EXISTS public.student_skills (
    id SERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    skill_name TEXT NOT NULL,
    skill_category TEXT NOT NULL DEFAULT 'Technical',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    source_certificate_id UUID REFERENCES public.certificates(id) ON DELETE SET NULL,
    proficiency TEXT NOT NULL DEFAULT 'intermediate',
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    first_detected TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_detected TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    occurrence_count INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT uq_student_skills_user_skill UNIQUE (user_id, skill_name)
);

CREATE INDEX IF NOT EXISTS idx_student_skills_user_id ON public.student_skills (user_id);
CREATE INDEX IF NOT EXISTS idx_student_skills_source_cert ON public.student_skills (source_certificate_id);

-- 6. User Corrections (Audit trail for human-in-the-loop field edits)
CREATE TABLE IF NOT EXISTS public.user_corrections (
    id SERIAL PRIMARY KEY,
    certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    field_name TEXT NOT NULL,
    original_value TEXT NOT NULL DEFAULT '',
    corrected_value TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_corrections_certificate_id ON public.user_corrections (certificate_id);
CREATE INDEX IF NOT EXISTS idx_user_corrections_user_id ON public.user_corrections (user_id);

-- 7. Model Feedback
CREATE TABLE IF NOT EXISTS public.model_feedback (
    id SERIAL PRIMARY KEY,
    certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    original_prediction TEXT NOT NULL DEFAULT '',
    original_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    corrected_label TEXT NOT NULL DEFAULT '',
    model_version TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_model_feedback_certificate_id ON public.model_feedback (certificate_id);
CREATE INDEX IF NOT EXISTS idx_model_feedback_user_id ON public.model_feedback (user_id);

-- 8. ML Experiments (Benchmark & Research Tracking)
CREATE TABLE IF NOT EXISTS public.experiments (
    id SERIAL PRIMARY KEY,
    experiment_id TEXT NOT NULL,
    date TEXT NOT NULL DEFAULT '',
    dataset_version TEXT NOT NULL DEFAULT '',
    feature_set TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
    validation_accuracy DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    macro_f1 DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    training_time DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    observations TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_experiments_experiment_id ON public.experiments (experiment_id);

-- 9. Achievements (Normalized structured achievements synced from verified documents)
CREATE TABLE IF NOT EXISTS public.achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    certificate_id UUID REFERENCES public.certificates(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    organization TEXT NOT NULL DEFAULT '',
    achievement_level TEXT NOT NULL DEFAULT '',
    issue_date TEXT NOT NULL DEFAULT '',
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_achievements_certificate_id UNIQUE (certificate_id)
);

CREATE INDEX IF NOT EXISTS idx_achievements_user_id ON public.achievements (user_id);

-- 10. AI Assistant Conversations & Messages
CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Career Advisor Chat',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON public.conversations (user_id);

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversations;
CREATE TRIGGER trg_conversations_updated_at
    BEFORE UPDATE ON public.conversations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    context_certificate_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_id ON public.chat_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id ON public.chat_messages (user_id);

-- 11. Resumes (Generated / compiled ATS resumes)
CREATE TABLE IF NOT EXISTS public.resumes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'ATS Resume',
    focus TEXT NOT NULL DEFAULT 'sde',
    template TEXT NOT NULL DEFAULT 'modern',
    structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    storage_bucket TEXT NOT NULL DEFAULT 'generated-resumes',
    storage_path TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resumes_user_id ON public.resumes (user_id);

DROP TRIGGER IF EXISTS trg_resumes_updated_at ON public.resumes;
CREATE TRIGGER trg_resumes_updated_at
    BEFORE UPDATE ON public.resumes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. Generated Reports (PDF/Markdown verification & portfolio reports)
CREATE TABLE IF NOT EXISTS public.generated_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    certificate_id UUID REFERENCES public.certificates(id) ON DELETE SET NULL,
    report_type TEXT NOT NULL DEFAULT 'portfolio',
    format TEXT NOT NULL DEFAULT 'pdf',
    storage_bucket TEXT NOT NULL DEFAULT 'generated-reports',
    storage_path TEXT NOT NULL DEFAULT '',
    file_size BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_generated_reports_user_id ON public.generated_reports (user_id);
CREATE INDEX IF NOT EXISTS idx_generated_reports_certificate_id ON public.generated_reports (certificate_id);

-- 13. Analytics Snapshots
CREATE TABLE IF NOT EXISTS public.analytics_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    total_certificates INTEGER NOT NULL DEFAULT 0,
    total_skills INTEGER NOT NULL DEFAULT 0,
    portfolio_completeness DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    snapshot_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_snapshots_user_id ON public.analytics_snapshots (user_id);

-- 14. ML Datasets & Model Registry Metadata
CREATE TABLE IF NOT EXISTS public.ml_datasets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    version TEXT NOT NULL DEFAULT '1.0',
    license TEXT NOT NULL DEFAULT '',
    sample_count INTEGER NOT NULL DEFAULT 0,
    storage_bytes BIGINT NOT NULL DEFAULT 0,
    manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ml_models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    task TEXT NOT NULL,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    storage_bucket TEXT NOT NULL DEFAULT 'ml-artifacts',
    storage_path TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ml_models_name_version UNIQUE (name, version)
);

-- 15. Migration ID Audit Map (Internal tracking for source -> Supabase UUID mapping)
CREATE TABLE IF NOT EXISTS public.migration_id_map (
    id SERIAL PRIMARY KEY,
    source_system TEXT NOT NULL,
    source_table TEXT NOT NULL,
    source_id TEXT NOT NULL,
    target_table TEXT NOT NULL,
    target_id UUID NOT NULL,
    migrated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_migration_source UNIQUE (source_system, source_table, source_id)
);
