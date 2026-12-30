-- ============================================================================
-- Gesso Lite — zip-staging bucket for bulk returns uploads
-- ============================================================================
-- Vercel caps Function request bodies at 4.5 MB, so large returns zips can't
-- be POSTed to /api/returns/zip-upload. Instead the browser uploads the zip
-- straight to this private bucket and the route is handed only the path.
--
-- The existing `course-files` bucket can't be reused: it allows only
-- doc/docx/odt/pdf and caps files at 10 MB.
--
-- Object path (within the bucket): {course_id}/{user_id}/{filename}.zip
--   storage.foldername(name)[1] = course_id
--   storage.foldername(name)[2] = user_id
--
-- NOTE: the Supabase project's global upload limit (Dashboard -> Storage ->
-- Settings) must be at least the largest zip you expect; the free plan caps
-- at 50 MB regardless of the bucket limit below.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'zip-staging',
  'zip-staging',
  false,
  200 * 1024 * 1024,
  ARRAY['application/zip', 'application/x-zip-compressed']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- An instructor may touch only their own folder, in a course they instruct.
-- The regex guard stops a malformed course segment from raising a cast error.

CREATE POLICY "zip staging insert own"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'zip-staging'
  AND (storage.foldername(name))[1] ~ '^[0-9]+$'
  AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.is_instructor_of_course(((storage.foldername(name))[1])::bigint)
);

CREATE POLICY "zip staging read own"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'zip-staging'
  AND (storage.foldername(name))[1] ~ '^[0-9]+$'
  AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.is_instructor_of_course(((storage.foldername(name))[1])::bigint)
);

CREATE POLICY "zip staging delete own"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'zip-staging'
  AND (storage.foldername(name))[1] ~ '^[0-9]+$'
  AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.is_instructor_of_course(((storage.foldername(name))[1])::bigint)
);
