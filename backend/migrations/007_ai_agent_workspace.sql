-- ============================================================================
-- CertiNexus AI — Migration 007: Next-Gen AI Agent Workspace Extensions
-- Adds HITL Expiring Approvals, Bounded Agent Runs/Events, Saved Prompts &
-- Responses, Conversation Modes & Privacy-Controlled Sharing.
-- Idempotent & preserves existing tables from Migration 005.
-- ============================================================================

-- 1. Extend ai_conversations for AI Modes, Labels, and Explicit Sharing
ALTER TABLE public.ai_conversations
    ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'general',
    ADD COLUMN IF NOT EXISTS is_shared BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS share_token VARCHAR(96),
    ADD COLUMN IF NOT EXISTS labels JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_conversations_share_token
    ON public.ai_conversations (share_token)
    WHERE share_token IS NOT NULL;

-- 2. Extend ai_user_settings for default AI mode
ALTER TABLE public.ai_user_settings
    ADD COLUMN IF NOT EXISTS default_mode TEXT NOT NULL DEFAULT 'general';

-- 3. Human-in-the-Loop Tool Approvals (Server-Verified Expiring Tokens)
CREATE TABLE IF NOT EXISTS public.ai_tool_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
    approval_token VARCHAR(96) NOT NULL UNIQUE,
    action_type TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    target_resource_type TEXT NOT NULL DEFAULT 'workspace',
    target_resource_id TEXT NOT NULL DEFAULT '',
    action_description TEXT NOT NULL DEFAULT '',
    consequences TEXT NOT NULL DEFAULT '',
    proposed_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending',
    execution_result JSONB NOT NULL DEFAULT '{}'::jsonb,
    expires_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_tool_approvals_user_status
    ON public.ai_tool_approvals (user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_tool_approvals_conv
    ON public.ai_tool_approvals (conversation_id, created_at DESC);

-- 4. Agent Graph Workflow Runs & Step Events
CREATE TABLE IF NOT EXISTS public.ai_agent_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
    workflow_name TEXT NOT NULL DEFAULT 'general',
    assistant_mode TEXT NOT NULL DEFAULT 'general',
    status TEXT NOT NULL DEFAULT 'running',
    step_count INTEGER NOT NULL DEFAULT 0,
    max_steps INTEGER NOT NULL DEFAULT 6,
    total_latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    error_message TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_user_conv
    ON public.ai_agent_runs (user_id, conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_agent_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id UUID NOT NULL REFERENCES public.ai_agent_runs(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    step_index INTEGER NOT NULL DEFAULT 0,
    node_name TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'completed',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    duration_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_events_run_step
    ON public.ai_agent_events (run_id, step_index ASC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_events_user
    ON public.ai_agent_events (user_id);

-- 5. Saved Prompts & Saved Responses (Workspace Library)
CREATE TABLE IF NOT EXISTS public.ai_saved_prompts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    prompt_text TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'general',
    category TEXT NOT NULL DEFAULT 'general',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_saved_prompts_user
    ON public.ai_saved_prompts (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_saved_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
    source_message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_saved_responses_user
    ON public.ai_saved_responses (user_id, created_at DESC);

-- ============================================================================
-- Enable Row Level Security (RLS) & Strict Per-User Policies
-- ============================================================================
ALTER TABLE public.ai_tool_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_saved_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_saved_responses ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'ai_tool_approvals',
        'ai_agent_runs',
        'ai_agent_events',
        'ai_saved_prompts',
        'ai_saved_responses'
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

GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.ai_tool_approvals,
    public.ai_agent_runs,
    public.ai_agent_events,
    public.ai_saved_prompts,
    public.ai_saved_responses
TO authenticated;
