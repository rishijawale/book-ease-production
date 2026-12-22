ALTER POLICY profiles_public_read ON public.profiles RENAME TO profiles_owner_read;
ALTER POLICY profiles_owner_read ON public.profiles TO authenticated USING (id = (select auth.uid()));
CREATE FUNCTION public.get_public_artist_profile(p_slug text)
RETURNS TABLE (id uuid, business_name text, owner_name text, city text, instagram text, upi_id text, profile_photo_url text, slug text, bio text, onboarded boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id, p.business_name, p.owner_name, p.city, p.instagram, p.upi_id, p.profile_photo_url, p.slug, p.bio, p.onboarded
  FROM public.profiles p
  WHERE p.onboarded = true AND p.slug = p_slug AND p_slug IS NOT NULL AND length(p_slug) BETWEEN 1 AND 200
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_public_artist_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_artist_profile(text) TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.get_public_artist_profile(text) IS 'Public booking-page projection by exact slug. Intentionally exposes only page-visible fields; never phone, address, or private preferences.';