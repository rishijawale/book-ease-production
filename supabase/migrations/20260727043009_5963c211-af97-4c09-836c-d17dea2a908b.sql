
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_set_updated_at() FROM PUBLIC, anon, authenticated;

-- Storage policies for bookease-media (public bucket)
CREATE POLICY "bookease_media_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'bookease-media');
CREATE POLICY "bookease_media_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bookease-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "bookease_media_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'bookease-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "bookease_media_owner_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bookease-media' AND (storage.foldername(name))[1] = auth.uid()::text);
