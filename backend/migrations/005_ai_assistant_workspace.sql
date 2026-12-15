-- ============================================================================
-- CertiNexus AI — Migration 005: Production AI Assistant Workspace & pgvector RAG
-- Target: Supabase PostgreSQL 15+ with pgvector & pg_trgm
-- Safe & idempotent: preserves existing public.conversations / public.chat_messages.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. AI Conversations (Workspace Sidebar, Folders, Pins, Archive, Provider Tracking)
CREATE TABLE IF NOT EXISTS public.ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    folder_id TEXT NOT NULL DEFAULT 'general',
    provider TEXT NOT NULL DEFAULT 'certinexus',
    model TEXT NOT NULL DEFAULT 'certinexus-rag-v2',
    status TEXT NOT NULL DEFAULT 'active',
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_updated
    ON public.ai_conversations (user_id, is_pinned DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_folder
    ON public.ai_conversations (user_id, folder_id, is_archived);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_title_trgm
    ON public.ai_conversations USING GIN (title gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_ai_conversations_updated_at ON public.ai_conversations;
CREATE TRIGGER trg_ai_conversations_updated_at
    BEFORE UPDATE ON public.ai_conversations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. AI Messages (Structured Parts, Branching/Regen Parent, Status, Telemetry)
CREATE TABLE IF NOT EXISTS public.ai_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    parent_message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    message_parts JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'completed',
    provider TEXT NOT NULL DEFAULT 'certinexus',
    model TEXT NOT NULL DEFAULT 'certinexus-rag-v2',
    token_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
    latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    first_token_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    feedback TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conv_created
    ON public.ai_messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_messages_user_id
    ON public.ai_messages (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_fts
    ON public.ai_messages USING GIN (to_tsvector('english', content));

-- 3. AI Attachments (Uploaded chat files persisted in Supabase Storage + OCR extract)
CREATE TABLE IF NOT EXISTS public.ai_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    file_size BIGINT NOT NULL DEFAULT 0,
    storage_bucket TEXT NOT NULL DEFAULT 'student-documents',
    storage_path TEXT NOT NULL DEFAULT '',
    processing_status TEXT NOT NULL DEFAULT 'completed',
    extracted_text TEXT NOT NULL DEFAULT '',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_attachments_user_conv
    ON public.ai_attachments (user_id, conversation_id, created_at DESC);

-- 4. AI Tool Executions (Audited Agentic Workflow Execution Log)
CREATE TABLE IF NOT EXISTS public.ai_tool_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    tool_name TEXT NOT NULL,
    input JSONB NOT NULL DEFAULT '{}'::jsonb,
    output JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'completed',
    execution_time DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_tool_executions_conv_created
    ON public.ai_tool_executions (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_tool_executions_user_tool
    ON public.ai_tool_executions (user_id, tool_name);

-- 5. Level 2 Memory: Conversation Summaries
CREATE TABLE IF NOT EXISTS public.ai_conversation_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL UNIQUE REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    summary TEXT NOT NULL DEFAULT '',
    turns_summarized INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_conv_summaries_user
    ON public.ai_conversation_summaries (user_id);

DROP TRIGGER IF EXISTS trg_ai_conv_summaries_updated_at ON public.ai_conversation_summaries;
CREATE TRIGGER trg_ai_conv_summaries_updated_at
    BEFORE UPDATE ON public.ai_conversation_summaries
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Level 3 Memory: User-Approved Persistent Academic & Career Context
CREATE TABLE IF NOT EXISTS public.ai_user_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    memory_content TEXT NOT NULL,
    memory_type TEXT NOT NULL DEFAULT 'general',
    source TEXT NOT NULL DEFAULT 'user_approved',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_user_memory_user_active
    ON public.ai_user_memory (user_id, is_active, updated_at DESC);

DROP TRIGGER IF EXISTS trg_ai_user_memory_updated_at ON public.ai_user_memory;
CREATE TRIGGER trg_ai_user_memory_updated_at
    BEFORE UPDATE ON public.ai_user_memory
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. RAG Document Chunks (Hybrid Vector Similarity + Full-Text Search)
CREATE TABLE IF NOT EXISTS public.ai_document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    document_id UUID,
    chunk_key TEXT NOT NULL,
    chunk_text TEXT NOT NULL,
    page_number INTEGER NOT NULL DEFAULT 1,
    section_name TEXT NOT NULL DEFAULT 'general',
    document_type TEXT NOT NULL DEFAULT 'certificate',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding vector(384),
    embedding_model TEXT NOT NULL DEFAULT 'local-hash-ngram-384v1',
    embedding_dim INTEGER NOT NULL DEFAULT 384,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ai_chunks_user_key UNIQUE (user_id, chunk_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_document_chunks_user_doc
    ON public.ai_document_chunks (user_id, document_id, document_type);
CREATE INDEX IF NOT EXISTS idx_ai_document_chunks_fts
    ON public.ai_document_chunks USING GIN (to_tsvector('english', chunk_text));
CREATE INDEX IF NOT EXISTS idx_ai_document_chunks_hnsw
    ON public.ai_document_chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- 8. User AI Assistant Preferences (No secrets stored here; server keys live only in backend env)
CREATE TABLE IF NOT EXISTS public.ai_user_settings (
    user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    default_provider TEXT NOT NULL DEFAULT 'certinexus',
    default_model TEXT NOT NULL DEFAULT 'certinexus-rag-v2',
    response_style TEXT NOT NULL DEFAULT 'balanced',
    temperature DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    max_tokens INTEGER NOT NULL DEFAULT 1500,
    streaming_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    preferred_language TEXT NOT NULL DEFAULT 'en',
    explanation_level TEXT NOT NULL DEFAULT 'university',
    allow_external_for_private_docs BOOLEAN NOT NULL DEFAULT FALSE,
    allow_portfolio_rag BOOLEAN NOT NULL DEFAULT TRUE,
    allow_memory BOOLEAN NOT NULL DEFAULT TRUE,
    retention_days INTEGER NOT NULL DEFAULT 180,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_ai_user_settings_updated_at ON public.ai_user_settings;
CREATE TRIGGER trg_ai_user_settings_updated_at
    BEFORE UPDATE ON public.ai_user_settings
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. AI Observability Logs (Latency, Token Counts, Retrieval & Tool Counts — No Sensitive Prompts)
CREATE TABLE IF NOT EXISTS public.ai_observability_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
    provider TEXT NOT NULL DEFAULT 'certinexus',
    model TEXT NOT NULL DEFAULT 'certinexus-rag-v2',
    first_token_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    total_latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    retrieval_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    retrieval_count INTEGER NOT NULL DEFAULT 0,
    tool_count INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'completed',
    error_code TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_obs_user_created
    ON public.ai_observability_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_obs_provider_status
    ON public.ai_observability_logs (provider, status, created_at DESC);

-- ============================================================================
-- Enable Row Level Security (RLS) & Strict Per-User Policies
-- ============================================================================
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_tool_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversation_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_user_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_observability_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'ai_conversations',
        'ai_messages',
        'ai_attachments',
        'ai_tool_executions',
        'ai_conversation_summaries',
        'ai_user_memory',
        'ai_document_chunks',
        'ai_user_settings',
        'ai_observability_logs'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((select auth.uid()) = user_id)',
            tbl || '_select_own', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id)',
            tbl || '_insert_own', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id)',
            tbl || '_update_own', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((select auth.uid()) = user_id)',
            tbl || '_delete_own', tbl
        );
    END LOOP;
END $$;

-- Least-privilege table grants (no anon access)
GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.ai_conversations,
    public.ai_messages,
    public.ai_attachments,
    public.ai_tool_executions,
    public.ai_conversation_summaries,
    public.ai_user_memory,
    public.ai_document_chunks,
    public.ai_user_settings,
    public.ai_observability_logs
TO authenticated;
