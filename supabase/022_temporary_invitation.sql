begin;

create table if not exists public.go_web_temporary_codes (
  email text primary key references public.go_email_invitations(email) on delete cascade,
  code_hash text not null,
  invite_hash text not null
);
alter table public.go_web_temporary_codes enable row level security;
revoke all on public.go_web_temporary_codes from public,anon,authenticated;

create or replace function public.go_web_admin_invite_temporary(p_email text,p_role text,p_code text)
returns void
language plpgsql security definer set search_path=''
as $$
declare address text:=lower(btrim(p_email)); approved_device text;
  placeholder text:=upper(replace(gen_random_uuid()::text,'-',''));
begin
  perform public.go_web_admin_require();
  if p_code is null or p_code !~ '^[A-F0-9]{8}(-[A-F0-9]{8}){3}$' then
    raise exception 'invalid_temporary_code';
  end if;
  select candidates.device_id into approved_device from (
    select device_id from public.go_email_device_binding where user_id=auth.uid()
    union all
    select device_id from public.go_device_binding where user_id=auth.uid()
  ) candidates where public.go_device_authorized(candidates.device_id) limit 1;
  if approved_device is null then raise exception 'owner_device_required'; end if;
  if exists (
    select 1 from auth.users u where lower(u.email)=address
      and (exists(select 1 from public.go_email_device_binding b where b.user_id=u.id)
        or exists(select 1 from public.go_device_binding b where b.user_id=u.id))
  ) then raise exception 'already_active'; end if;
  perform public.go_invite_account(address,p_role,placeholder,approved_device);
  insert into public.go_web_temporary_codes(email,code_hash,invite_hash)
    values(address,encode(sha256(convert_to(p_code,'UTF8')),'hex'),
      encode(sha256(convert_to(placeholder,'UTF8')),'hex'))
    on conflict(email) do update set code_hash=excluded.code_hash,invite_hash=excluded.invite_hash;
end;
$$;

create or replace function public.go_web_temporary_invite_available(p_email text,p_code text)
returns boolean
language sql stable security definer set search_path=''
as $$
  select coalesce(p_code ~ '^[A-F0-9]{8}(-[A-F0-9]{8}){3}$',false) and exists (
    select 1 from public.go_email_invitations i
    join public.go_web_temporary_codes c on c.email=i.email and c.invite_hash=i.identification_hash
    where i.email=lower(btrim(p_email)) and i.accepted_by is null and i.expires_at>now()
      and c.code_hash=encode(sha256(convert_to(p_code,'UTF8')),'hex')
  );
$$;

create or replace function public.go_web_complete_temporary_invite(p_code text)
returns void
language plpgsql security definer set search_path=''
as $$
declare address text;
begin
  if p_code is null or p_code !~ '^[A-F0-9]{8}(-[A-F0-9]{8}){3}$' then
    raise exception 'invalid_temporary_code';
  end if;
  select lower(email) into address from auth.users
    where id=auth.uid() and email_confirmed_at is not null;
  if address is null then raise exception 'verified_email_required'; end if;
  update public.go_email_invitations i set identification_hash=null
    from public.go_web_temporary_codes c
    where i.email=address and i.accepted_by is null and i.expires_at>now()
      and c.email=i.email and c.invite_hash=i.identification_hash
      and c.code_hash=encode(sha256(convert_to(p_code,'UTF8')),'hex');
  if not found then raise exception 'invalid_temporary_code'; end if;
  delete from public.go_web_temporary_codes where email=address;
  insert into public.audit_logs(actor,action) values(auth.uid(),'complete_temporary_invitation');
end;
$$;

revoke all on function public.go_web_admin_invite_temporary(text,text,text),
  public.go_web_temporary_invite_available(text,text),public.go_web_complete_temporary_invite(text)
  from public,anon,authenticated;
grant execute on function public.go_web_admin_invite_temporary(text,text,text),
  public.go_web_complete_temporary_invite(text) to authenticated;
grant execute on function public.go_web_temporary_invite_available(text,text) to anon,authenticated;

notify pgrst,'reload schema';
commit;
