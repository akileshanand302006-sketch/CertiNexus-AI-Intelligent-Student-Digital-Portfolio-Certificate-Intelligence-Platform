-- CertiNexus AI — Supabase Storage Buckets & Object RLS Policies (Migration 003)

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('student-documents', 'student-documents', false, 20971520, ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/tiff']),
    ('generated-reports', 'generated-reports', false, 20971520, ARRAY['application/pdf', 'text/markdown', 'text/plain']),
    ('generated-resumes', 'generated-resumes', false, 20971520, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
    ('profile-assets', 'profile-assets', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('ml-artifacts', 'ml-artifacts', false, 52428800, ARRAY['application/json', 'text/csv', 'text/markdown', 'application/octet-stream'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Per-user object isolation for private user buckets (folder layout: <user_id>/<filename>)
DROP POLICY IF EXISTS certinexus_storage_select_own ON storage.objects;
DROP POLICY IF EXISTS certinexus_storage_insert_own ON storage.objects;
DROP POLICY IF EXISTS certinexus_storage_update_own ON storage.objects;
DROP POLICY IF EXISTS certinexus_storage_delete_own ON storage.objects;

CREATE POLICY certinexus_storage_select_own ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id IN ('student-documents', 'generated-reports', 'generated-resumes', 'profile-assets')
        AND (storage.foldername(name))[1] = (select auth.uid())::text
    );

CREATE POLICY certinexus_storage_insert_own ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id IN ('student-documents', 'generated-reports', 'generated-resumes', 'profile-assets')
        AND (storage.foldername(name))[1] = (select auth.uid())::text
    );

CREATE POLICY certinexus_storage_update_own ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id IN ('student-documents', 'generated-reports', 'generated-resumes', 'profile-assets')
        AND (storage.foldername(name))[1] = (select auth.uid())::text
    )
    WITH CHECK (
        bucket_id IN ('student-documents', 'generated-reports', 'generated-resumes', 'profile-assets')
        AND (storage.foldername(name))[1] = (select auth.uid())::text
    );

CREATE POLICY certinexus_storage_delete_own ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id IN ('student-documents', 'generated-reports', 'generated-resumes', 'profile-assets')
        AND (storage.foldername(name))[1] = (select auth.uid())::text
    );
