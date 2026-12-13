-- CertiNexus AI — Row Level Security (RLS) Policies (Migration 002)
-- Every public table enforces RLS. Policies target `authenticated` and wrap `auth.uid()` in `(select ...)`.

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ocr_regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracted_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ml_datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ml_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_id_map ENABLE ROW LEVEL SECURITY;

-- Clean idempotent policy recreation helper
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    END LOOP;
END $$;

-- users: owner-only access (prevents leaking email / hashed_password to other users or anon)
CREATE POLICY users_select_own ON public.users
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = id OR (select auth.uid()) = auth_user_id);

CREATE POLICY users_insert_own ON public.users
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = id OR (select auth.uid()) = auth_user_id);

CREATE POLICY users_update_own ON public.users
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = id OR (select auth.uid()) = auth_user_id)
    WITH CHECK ((select auth.uid()) = id OR (select auth.uid()) = auth_user_id);

-- certificates: owner full CRUD
CREATE POLICY certificates_select_own ON public.certificates
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY certificates_insert_own ON public.certificates
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY certificates_update_own ON public.certificates
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY certificates_delete_own ON public.certificates
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- ocr_regions: scoped via parent certificate ownership
CREATE POLICY ocr_regions_select_own ON public.ocr_regions
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

CREATE POLICY ocr_regions_insert_own ON public.ocr_regions
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

CREATE POLICY ocr_regions_update_own ON public.ocr_regions
    FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

CREATE POLICY ocr_regions_delete_own ON public.ocr_regions
    FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

-- extracted_entities: scoped via parent certificate ownership
CREATE POLICY extracted_entities_select_own ON public.extracted_entities
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

CREATE POLICY extracted_entities_insert_own ON public.extracted_entities
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

CREATE POLICY extracted_entities_update_own ON public.extracted_entities
    FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

CREATE POLICY extracted_entities_delete_own ON public.extracted_entities
    FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.certificates c WHERE c.id = certificate_id AND c.user_id = (select auth.uid())));

-- student_skills
CREATE POLICY student_skills_select_own ON public.student_skills
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY student_skills_insert_own ON public.student_skills
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY student_skills_update_own ON public.student_skills
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY student_skills_delete_own ON public.student_skills
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- user_corrections
CREATE POLICY user_corrections_select_own ON public.user_corrections
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY user_corrections_insert_own ON public.user_corrections
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

-- model_feedback
CREATE POLICY model_feedback_select_own ON public.model_feedback
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY model_feedback_insert_own ON public.model_feedback
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

-- achievements
CREATE POLICY achievements_select_own ON public.achievements
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY achievements_insert_own ON public.achievements
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY achievements_update_own ON public.achievements
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY achievements_delete_own ON public.achievements
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- conversations & chat_messages
CREATE POLICY conversations_select_own ON public.conversations
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY conversations_insert_own ON public.conversations
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY conversations_update_own ON public.conversations
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY conversations_delete_own ON public.conversations
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY chat_messages_select_own ON public.chat_messages
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY chat_messages_insert_own ON public.chat_messages
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

-- resumes
CREATE POLICY resumes_select_own ON public.resumes
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY resumes_insert_own ON public.resumes
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY resumes_update_own ON public.resumes
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY resumes_delete_own ON public.resumes
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- generated_reports
CREATE POLICY generated_reports_select_own ON public.generated_reports
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY generated_reports_insert_own ON public.generated_reports
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY generated_reports_delete_own ON public.generated_reports
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- analytics_snapshots
CREATE POLICY analytics_snapshots_select_own ON public.analytics_snapshots
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY analytics_snapshots_insert_own ON public.analytics_snapshots
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

-- Read-only ML research catalogs for authenticated users (writes via backend service_role)
CREATE POLICY experiments_select_authenticated ON public.experiments
    FOR SELECT TO authenticated
    USING (true);

CREATE POLICY ml_datasets_select_authenticated ON public.ml_datasets
    FOR SELECT TO authenticated
    USING (true);

CREATE POLICY ml_models_select_authenticated ON public.ml_models
    FOR SELECT TO authenticated
    USING (true);

-- Explicit least-privilege table & sequence grants (RLS enforces row ownership for `authenticated`)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, PUBLIC;
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ocr_regions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extracted_entities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_skills TO authenticated;
GRANT SELECT, INSERT ON public.user_corrections TO authenticated;
GRANT SELECT, INSERT ON public.model_feedback TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.achievements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
GRANT SELECT, INSERT ON public.chat_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resumes TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.generated_reports TO authenticated;
GRANT SELECT, INSERT ON public.analytics_snapshots TO authenticated;
GRANT SELECT ON public.experiments, public.ml_datasets, public.ml_models TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
