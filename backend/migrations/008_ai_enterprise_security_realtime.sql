-- ============================================================================
-- CertiNexus AI — Migration 008: Enterprise Security, Multi-Tenant RBAC,
-- Session Revocation, Realtime Notifications & Yjs Collaboration
-- Idempotent & targets Supabase PostgreSQL 15+
-- ============================================================================

-- 1. Multi-Tenant Institutions & Explicit Access Grants
CREATE TABLE IF NOT EXISTS public.institutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    domain VARCHAR(180) DEFAULT '',
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.institution_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'student',
    department TEXT NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_inst_member UNIQUE (institution_id, user_id),
    CONSTRAINT chk_inst_role CHECK (role IN ('student', 'faculty', 'institution_admin'))
);

CREATE INDEX IF NOT EXISTS idx_inst_memberships_user ON public.institution_memberships (user_id);
CREATE INDEX IF NOT EXISTS idx_inst_memberships_inst ON public.institution_memberships (institution_id, role);

-- Faculty NEVER gets default access to private student records; grants are explicit
CREATE TABLE IF NOT EXISTS public.faculty_student_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    faculty_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    scope VARCHAR(48) NOT NULL DEFAULT 'resume_review',
    can_suggest_edits BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_faculty_student_scope UNIQUE (student_id, faculty_id, scope)
);

CREATE INDEX IF NOT EXISTS idx_fsg_student ON public.faculty_student_grants (student_id);
CREATE INDEX IF NOT EXISTS idx_fsg_faculty ON public.faculty_student_grants (faculty_id);

-- 2. Extend users for institution affinity, verification, and global session invalidation
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

-- 3. Multi-Device Auth Sessions & Revocation Registry
CREATE TABLE IF NOT EXISTS public.auth_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    jti_hash VARCHAR(64) NOT NULL UNIQUE,
    refresh_jti_hash VARCHAR(64) NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    ip_prefix VARCHAR(64) NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active ON public.auth_sessions (user_id, revoked_at, expires_at DESC);

-- 4. User-Scoped Realtime Notifications
CREATE TABLE IF NOT EXISTS public.user_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    category VARCHAR(48) NOT NULL DEFAULT 'system',
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    resource_type VARCHAR(64) DEFAULT '',
    resource_id VARCHAR(128) DEFAULT '',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created ON public.user_notifications (user_id, is_read, created_at DESC);

-- 5. Real-Time Yjs Collaborative Editing Sessions (Shared Resume / Mentor Review)
CREATE TABLE IF NOT EXISTS public.collaboration_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    resource_type VARCHAR(48) NOT NULL DEFAULT 'resume',
    resource_id VARCHAR(128) NOT NULL,
    title TEXT NOT NULL DEFAULT 'Collaborative Review Session',
    yjs_state_b64 TEXT NOT NULL DEFAULT '',
    snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_collab_sessions_owner ON public.collaboration_sessions (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_collab_sessions_resource ON public.collaboration_sessions (resource_type, resource_id);

CREATE TABLE IF NOT EXISTS public.collaboration_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.collaboration_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'editor',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_collab_session_user UNIQUE (session_id, user_id),
    CONSTRAINT chk_collab_role CHECK (role IN ('owner', 'editor', 'commenter'))
);

CREATE INDEX IF NOT EXISTS idx_collab_participants_user ON public.collaboration_participants (user_id);

-- 6. Remediate RLS & Append-Only Audit Policies on Migration 006 Tables + Enable RLS on New Tables
ALTER TABLE public.document_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculty_student_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collaboration_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collaboration_participants ENABLE ROW LEVEL SECURITY;

-- document_processing_jobs (owner CRUD)
DROP POLICY IF EXISTS dpj_owner_all ON public.document_processing_jobs;
CREATE POLICY dpj_owner_all ON public.document_processing_jobs
    FOR ALL TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

-- share_links (owner CRUD)
DROP POLICY IF EXISTS share_links_owner_all ON public.share_links;
CREATE POLICY share_links_owner_all ON public.share_links
    FOR ALL TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

-- audit_events (append-only for user: SELECT & INSERT only, no UPDATE/DELETE to resist tampering)
DROP POLICY IF EXISTS audit_events_owner_all ON public.audit_events;
DROP POLICY IF EXISTS audit_events_select_own ON public.audit_events;
DROP POLICY IF EXISTS audit_events_insert_own ON public.audit_events;
CREATE POLICY audit_events_select_own ON public.audit_events
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);
CREATE POLICY audit_events_insert_own ON public.audit_events
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

-- institutions & memberships (tenant-scoped visibility)
DROP POLICY IF EXISTS institutions_member_select ON public.institutions;
CREATE POLICY institutions_member_select ON public.institutions
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.institution_memberships m WHERE m.institution_id = id AND m.user_id = (select auth.uid())));

DROP POLICY IF EXISTS memberships_own_select ON public.institution_memberships;
CREATE POLICY memberships_own_select ON public.institution_memberships
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

-- faculty_student_grants (visible only to student or granted faculty)
DROP POLICY IF EXISTS fsg_participant_select ON public.faculty_student_grants;
DROP POLICY IF EXISTS fsg_student_manage ON public.faculty_student_grants;
CREATE POLICY fsg_participant_select ON public.faculty_student_grants
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = student_id OR (select auth.uid()) = faculty_id);
CREATE POLICY fsg_student_manage ON public.faculty_student_grants
    FOR ALL TO authenticated
    USING ((select auth.uid()) = student_id)
    WITH CHECK ((select auth.uid()) = student_id);

-- auth_sessions (strictly owner)
DROP POLICY IF EXISTS auth_sessions_owner_all ON public.auth_sessions;
CREATE POLICY auth_sessions_owner_all ON public.auth_sessions
    FOR ALL TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

-- user_notifications (strictly owner)
DROP POLICY IF EXISTS user_notifications_owner_all ON public.user_notifications;
CREATE POLICY user_notifications_owner_all ON public.user_notifications
    FOR ALL TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

-- collaboration_sessions & participants
DROP POLICY IF EXISTS collab_sessions_participant_select ON public.collaboration_sessions;
DROP POLICY IF EXISTS collab_sessions_owner_manage ON public.collaboration_sessions;
CREATE POLICY collab_sessions_participant_select ON public.collaboration_sessions
    FOR SELECT TO authenticated
    USING (
        (select auth.uid()) = owner_id
        OR EXISTS (SELECT 1 FROM public.collaboration_participants cp WHERE cp.session_id = id AND cp.user_id = (select auth.uid()))
    );
CREATE POLICY collab_sessions_owner_manage ON public.collaboration_sessions
    FOR ALL TO authenticated
    USING ((select auth.uid()) = owner_id)
    WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS collab_participants_select ON public.collaboration_participants;
DROP POLICY IF EXISTS collab_participants_owner_manage ON public.collaboration_participants;
CREATE POLICY collab_participants_select ON public.collaboration_participants
    FOR SELECT TO authenticated
    USING (
        (select auth.uid()) = user_id
        OR EXISTS (SELECT 1 FROM public.collaboration_sessions cs WHERE cs.id = session_id AND cs.owner_id = (select auth.uid()))
    );
CREATE POLICY collab_participants_owner_manage ON public.collaboration_participants
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.collaboration_sessions cs WHERE cs.id = session_id AND cs.owner_id = (select auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM public.collaboration_sessions cs WHERE cs.id = session_id AND cs.owner_id = (select auth.uid())));

-- Grants (strict authenticated minimum privileges; no anon grants)
REVOKE ALL ON public.audit_events FROM anon, authenticated;
GRANT SELECT, INSERT ON public.audit_events TO authenticated;
GRANT SELECT ON public.institutions, public.institution_memberships TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.faculty_student_grants,
    public.auth_sessions,
    public.user_notifications,
    public.collaboration_sessions,
    public.collaboration_participants
TO authenticated;
