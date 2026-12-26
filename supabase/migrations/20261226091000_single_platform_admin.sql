-- Keep production operator access to Rushikesh's account only.
delete from public.platform_admins
where user_id <> 'f8756a63-fc3e-47a4-96de-6cbe19f60cea';
