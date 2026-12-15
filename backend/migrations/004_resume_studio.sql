-- ============================================================================
-- CertiNexus AI — Migration 004: Resume Studio Relational Schema & RLS
-- Target: Supabase PostgreSQL 15+
-- Safe & idempotent: preserves existing public.resumes rows and API compatibility.
-- ============================================================================

-- 1. Extend existing public.resumes cleanly with Resume Studio columns
ALTER TABLE public.resumes
    ADD COLUMN IF NOT EXISTS target_role TEXT NOT NULL DEFAULT 'Software Developer',
    ADD COLUMN IF NOT EXISTS template_id TEXT NOT NULL DEFAULT 'modern_two_column',
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Draft',
    ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT 'IN',
    ADD COLUMN IF NOT EXISTS page_size TEXT NOT NULL DEFAULT 'A4',
    ADD COLUMN IF NOT EXISTS page_count INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS current_version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS is_master BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_exported_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_resumes_user_updated ON public.resumes (user_id, updated_at DESC);

-- Ensure updated_at trigger exists on public.resumes
DROP TRIGGER IF EXISTS trg_resumes_updated_at ON public.resumes;
CREATE TRIGGER trg_resumes_updated_at
    BEFORE UPDATE ON public.resumes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Resume Templates Catalog
CREATE TABLE IF NOT EXISTS public.resume_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    layout_type TEXT NOT NULL DEFAULT 'single_column',
    preview_path TEXT NOT NULL DEFAULT '',
    template_definition JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Resume Sections (normalized per-resume ordering, visibility, heading settings)
CREATE TABLE IF NOT EXISTS public.resume_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
    section_type TEXT NOT NULL,
    heading TEXT NOT NULL,
    column_slot TEXT NOT NULL DEFAULT 'main',
    display_order INTEGER NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_sections_resume_order ON public.resume_sections (resume_id, display_order);

DROP TRIGGER IF EXISTS trg_resume_sections_updated_at ON public.resume_sections;
CREATE TRIGGER trg_resume_sections_updated_at
    BEFORE UPDATE ON public.resume_sections
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Resume Entries (repeatable entries inside each section)
CREATE TABLE IF NOT EXISTS public.resume_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id UUID NOT NULL REFERENCES public.resume_sections(id) ON DELETE CASCADE,
    entry_type TEXT NOT NULL DEFAULT 'standard',
    content JSONB NOT NULL DEFAULT '{}'::jsonb,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_entries_section_order ON public.resume_entries (section_id, display_order);

DROP TRIGGER IF EXISTS trg_resume_entries_updated_at ON public.resume_entries;
CREATE TRIGGER trg_resume_entries_updated_at
    BEFORE UPDATE ON public.resume_entries
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Resume Design Settings (1-to-1 customization JSON per resume)
CREATE TABLE IF NOT EXISTS public.resume_design_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL UNIQUE REFERENCES public.resumes(id) ON DELETE CASCADE,
    customization JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_design_settings_resume_id ON public.resume_design_settings (resume_id);

DROP TRIGGER IF EXISTS trg_resume_design_settings_updated_at ON public.resume_design_settings;
CREATE TRIGGER trg_resume_design_settings_updated_at
    BEFORE UPDATE ON public.resume_design_settings
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Resume Versions (full snapshots + modified sections tracking)
CREATE TABLE IF NOT EXISTS public.resume_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL DEFAULT 1,
    label TEXT NOT NULL DEFAULT '',
    snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    changed_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_versions_resume_ver ON public.resume_versions (resume_id, version_number DESC);

-- 7. Cover Letters (matching resume design & context)
CREATE TABLE IF NOT EXISTS public.cover_letters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT 'Cover Letter',
    company TEXT NOT NULL DEFAULT '',
    job_title TEXT NOT NULL DEFAULT '',
    recipient_name TEXT NOT NULL DEFAULT 'Hiring Manager',
    content JSONB NOT NULL DEFAULT '{}'::jsonb,
    design_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cover_letters_user_id ON public.cover_letters (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_cover_letters_resume_id ON public.cover_letters (resume_id);

DROP TRIGGER IF EXISTS trg_cover_letters_updated_at ON public.cover_letters;
CREATE TRIGGER trg_cover_letters_updated_at
    BEFORE UPDATE ON public.cover_letters
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Resume Imports (uploaded PDF/DOCX/image extraction audit & storage ref)
CREATE TABLE IF NOT EXISTS public.resume_imports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    original_filename TEXT NOT NULL DEFAULT '',
    storage_bucket TEXT NOT NULL DEFAULT 'student-documents',
    storage_path TEXT NOT NULL DEFAULT '',
    extraction_status TEXT NOT NULL DEFAULT 'completed',
    extracted_content JSONB NOT NULL DEFAULT '{}'::jsonb,
    uncertain_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_imports_user_id ON public.resume_imports (user_id, created_at DESC);

-- 9. Resume Exports (generated PDF/DOCX export history & Supabase Storage paths)
CREATE TABLE IF NOT EXISTS public.resume_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    storage_bucket TEXT NOT NULL DEFAULT 'generated-resumes',
    file_path TEXT NOT NULL DEFAULT '',
    format TEXT NOT NULL DEFAULT 'pdf',
    page_size TEXT NOT NULL DEFAULT 'A4',
    export_status TEXT NOT NULL DEFAULT 'completed',
    file_size BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_exports_resume_id ON public.resume_exports (resume_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resume_exports_user_id ON public.resume_exports (user_id);

-- Allow DOCX imports inside student-documents bucket too
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/tiff',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'
]
WHERE id = 'student-documents';

-- 10. Row Level Security Policies
ALTER TABLE public.resume_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_design_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cover_letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_exports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS resume_templates_select_authenticated ON public.resume_templates;
CREATE POLICY resume_templates_select_authenticated ON public.resume_templates
    FOR SELECT TO authenticated USING (is_active = TRUE);

-- resume_sections via parent resume ownership
DROP POLICY IF EXISTS resume_sections_select_own ON public.resume_sections;
DROP POLICY IF EXISTS resume_sections_insert_own ON public.resume_sections;
DROP POLICY IF EXISTS resume_sections_update_own ON public.resume_sections;
DROP POLICY IF EXISTS resume_sections_delete_own ON public.resume_sections;

CREATE POLICY resume_sections_select_own ON public.resume_sections FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_sections_insert_own ON public.resume_sections FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_sections_update_own ON public.resume_sections FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_sections_delete_own ON public.resume_sections FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));

-- resume_entries via section -> resume ownership
DROP POLICY IF EXISTS resume_entries_select_own ON public.resume_entries;
DROP POLICY IF EXISTS resume_entries_insert_own ON public.resume_entries;
DROP POLICY IF EXISTS resume_entries_update_own ON public.resume_entries;
DROP POLICY IF EXISTS resume_entries_delete_own ON public.resume_entries;

CREATE POLICY resume_entries_select_own ON public.resume_entries FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resume_sections s JOIN public.resumes r ON r.id = s.resume_id WHERE s.id = section_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_entries_insert_own ON public.resume_entries FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.resume_sections s JOIN public.resumes r ON r.id = s.resume_id WHERE s.id = section_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_entries_update_own ON public.resume_entries FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resume_sections s JOIN public.resumes r ON r.id = s.resume_id WHERE s.id = section_id AND r.user_id = (select auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM public.resume_sections s JOIN public.resumes r ON r.id = s.resume_id WHERE s.id = section_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_entries_delete_own ON public.resume_entries FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resume_sections s JOIN public.resumes r ON r.id = s.resume_id WHERE s.id = section_id AND r.user_id = (select auth.uid())));

-- resume_design_settings via resume ownership
DROP POLICY IF EXISTS resume_design_settings_select_own ON public.resume_design_settings;
DROP POLICY IF EXISTS resume_design_settings_insert_own ON public.resume_design_settings;
DROP POLICY IF EXISTS resume_design_settings_update_own ON public.resume_design_settings;
DROP POLICY IF EXISTS resume_design_settings_delete_own ON public.resume_design_settings;

CREATE POLICY resume_design_settings_select_own ON public.resume_design_settings FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_design_settings_insert_own ON public.resume_design_settings FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_design_settings_update_own ON public.resume_design_settings FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_design_settings_delete_own ON public.resume_design_settings FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));

-- resume_versions via resume ownership
DROP POLICY IF EXISTS resume_versions_select_own ON public.resume_versions;
DROP POLICY IF EXISTS resume_versions_insert_own ON public.resume_versions;
DROP POLICY IF EXISTS resume_versions_delete_own ON public.resume_versions;

CREATE POLICY resume_versions_select_own ON public.resume_versions FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_versions_insert_own ON public.resume_versions FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));
CREATE POLICY resume_versions_delete_own ON public.resume_versions FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = (select auth.uid())));

-- cover_letters: owner CRUD
DROP POLICY IF EXISTS cover_letters_select_own ON public.cover_letters;
DROP POLICY IF EXISTS cover_letters_insert_own ON public.cover_letters;
DROP POLICY IF EXISTS cover_letters_update_own ON public.cover_letters;
DROP POLICY IF EXISTS cover_letters_delete_own ON public.cover_letters;

CREATE POLICY cover_letters_select_own ON public.cover_letters FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY cover_letters_insert_own ON public.cover_letters FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY cover_letters_update_own ON public.cover_letters FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY cover_letters_delete_own ON public.cover_letters FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- resume_imports: owner CRUD
DROP POLICY IF EXISTS resume_imports_select_own ON public.resume_imports;
DROP POLICY IF EXISTS resume_imports_insert_own ON public.resume_imports;
DROP POLICY IF EXISTS resume_imports_delete_own ON public.resume_imports;

CREATE POLICY resume_imports_select_own ON public.resume_imports FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY resume_imports_insert_own ON public.resume_imports FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY resume_imports_delete_own ON public.resume_imports FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- resume_exports: owner CRUD
DROP POLICY IF EXISTS resume_exports_select_own ON public.resume_exports;
DROP POLICY IF EXISTS resume_exports_insert_own ON public.resume_exports;
DROP POLICY IF EXISTS resume_exports_delete_own ON public.resume_exports;

CREATE POLICY resume_exports_select_own ON public.resume_exports FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY resume_exports_insert_own ON public.resume_exports FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY resume_exports_delete_own ON public.resume_exports FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- Least-privilege table grants
GRANT SELECT ON public.resume_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resume_sections, public.resume_entries, public.resume_design_settings, public.cover_letters TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.resume_versions, public.resume_imports, public.resume_exports TO authenticated;
