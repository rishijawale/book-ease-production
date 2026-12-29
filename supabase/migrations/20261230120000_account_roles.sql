-- Pin the sole existing operator by UUID. Never infer privileges from an email on sign-up.
create table public.protected_operator (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references public.platform_admins(user_id)
    on update restrict on delete restrict
);
alter table public.protected_operator enable row level security;
revoke all on public.protected_operator from public, anon, authenticated, service_role;
insert into public.protected_operator(user_id)
values ((select user_id from public.platform_admins));

create function public.account_roles(
  search_text text default '', page_number integer default 0,
  target_id uuid default null, new_role text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  owner_id uuid;
  recipient auth.users;
  promote boolean;
  changed integer;
begin
  if not exists (select 1 from public.platform_admins where user_id = actor) then
    raise exception 'Admin only';
  end if;
  select user_id into strict owner_id from public.protected_operator;
  if target_id is not null or new_role is not null then
    if actor is distinct from owner_id then raise exception 'Only the protected admin can change roles'; end if;
    if target_id is null or new_role is null or new_role not in ('Admin','Artist') then
      raise exception 'Invalid role request';
    end if;
    if target_id = owner_id then raise exception 'Protected admin cannot be demoted'; end if;
    select * into recipient from auth.users where id=target_id and deleted_at is null for update;
    if not found then raise exception 'Account unavailable'; end if;
    promote := new_role='Admin';
    if promote then
      if recipient.email_confirmed_at is null or recipient.email is null or recipient.banned_until > now() then
        raise exception 'A verified, enabled login is required';
      end if;
      insert into public.platform_admins(user_id) values(target_id) on conflict do nothing;
    else
      delete from public.platform_admins where user_id=target_id;
    end if;
    get diagnostics changed = row_count;
    if changed <> 1 then raise exception 'Role already changed. Refresh the list.'; end if;
    insert into public.admin_activity(actor_id,artist_id,action,details)
    values(actor,target_id,case when promote then 'promoted_to_admin' else 'demoted_to_artist' end,
      jsonb_build_object('account',recipient.email,'by',actor));
    return jsonb_build_object('role',new_role);
  end if;
  if page_number is null or page_number not between 0 and 1000000 then raise exception 'Invalid page'; end if;
  return jsonb_build_object('canManage',actor=owner_id,'accounts',(
    select coalesce(jsonb_agg(t),'[]'::jsonb) from (
      select u.id, u.email, p.owner_name as name, p.phone,
        case when a.user_id is null then 'Artist' else 'Admin' end as role,
        u.id=owner_id as protected,
        u.email_confirmed_at is not null and u.email is not null and
          (u.banned_until is null or u.banned_until<=now()) as eligible
      from auth.users u left join public.profiles p on p.id=u.id
      left join public.platform_admins a on a.user_id=u.id
      where u.deleted_at is null and strpos(lower(concat_ws(' ',u.email,p.owner_name,p.phone)),
        lower(trim(coalesce(search_text,''))))>0
      order by (u.id=owner_id) desc, (a.user_id is not null) desc, u.email, u.id
      limit 51 offset page_number*50
    ) t
  ));
end $$;
revoke all on function public.account_roles(text,integer,uuid,text) from public,anon;
grant execute on function public.account_roles(text,integer,uuid,text) to authenticated;
