INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bookease-media',
  'bookease-media',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "bookease_media_read" ON storage.objects;
CREATE POLICY "bookease_media_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'bookease-media');

DROP POLICY IF EXISTS "bookease_media_owner_insert" ON storage.objects;
CREATE POLICY "bookease_media_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'bookease-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "bookease_media_owner_update" ON storage.objects;
CREATE POLICY "bookease_media_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'bookease-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'bookease-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "bookease_media_owner_delete" ON storage.objects;
CREATE POLICY "bookease_media_owner_delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'bookease-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
