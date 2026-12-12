begin;

create table if not exists public.go_web_invite_phones (
  email text primary key references public.go_email_invitations(email) on delete cascade,
  phone text not null unique check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  invite_hash text not null,
  confirmed_at timestamptz
);
alter table public.go_web_invite_phones enable row level security;
revoke all on public.go_web_invite_phones from public,anon,authenticated;

create or replace function public.go_web_admin_invite_phone(p_email text,p_role text,p_phone text,p_code text)
returns void language plpgsql security definer set search_path='' as $$
declare address text:=lower(btrim(p_email)); invite_key text;
begin
  perform public.go_web_admin_require();
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{6,14}$' then raise exception 'invalid_invite_phone'; end if;
  if exists(select 1 from public.go_device_binding b where b.phone=p_phone)
    or exists(select 1 from public.go_owner_admission a where a.phone=p_phone)
    or exists(select 1 from auth.users u
      where '+'||ltrim(u.phone,'+')=p_phone and lower(u.email) is distinct from address)
  then raise exception 'invite_phone_in_use'; end if;

  if p_code is null then
    perform public.go_web_admin_invite(address,p_role);
    update public.go_email_invitations set identification_hash=replace(gen_random_uuid()::text,'-','')
      where email=address returning identification_hash into invite_key;
  else
    perform public.go_web_admin_invite_temporary(address,p_role,p_code);
    select identification_hash into invite_key from public.go_email_invitations where email=address;
  end if;

  insert into public.go_web_invite_phones(email,phone,invite_hash)
    values(address,p_phone,invite_key)
    on conflict(email) do update set phone=excluded.phone,invite_hash=excluded.invite_hash,confirmed_at=null;
exception when unique_violation then raise exception 'invite_phone_in_use';
end;
$$;

create or replace function public.go_web_my_invite_phone()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from auth.users u
    join public.go_web_invite_phones p on p.email=lower(u.email)
    join public.go_email_invitations i on i.email=p.email and i.identification_hash=p.invite_hash
    where u.id=auth.uid() and u.email_confirmed_at is not null and p.confirmed_at is null
  );
$$;

create or replace function public.go_web_confirm_invite_phone(p_phone text,p_code text,p_finish boolean)
returns void language plpgsql security definer set search_path='' as $$
declare address text; invite public.go_email_invitations; reservation public.go_web_invite_phones;
begin
  select lower(email) into address from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if address is null then raise exception 'verified_email_required'; end if;
  select * into invite from public.go_email_invitations where email=address for update;
  select * into reservation from public.go_web_invite_phones where email=address for update;
  if reservation.phone is distinct from p_phone or p_phone is null then raise exception 'invite_phone_mismatch'; end if;
  if reservation.confirmed_at is not null and invite.identification_hash is null then return; end if;
  if invite.accepted_by is not null or invite.expires_at<=now()
    or invite.identification_hash is distinct from reservation.invite_hash
  then raise exception 'invitation_unavailable'; end if;
  if exists(select 1 from public.go_web_temporary_codes c
      where c.email=address and c.invite_hash=invite.identification_hash)
    and not public.go_web_temporary_invite_available(address,p_code)
  then raise exception 'invalid_temporary_code'; end if;

  if p_finish then
    update public.go_web_invite_phones set confirmed_at=now() where email=address;
    update public.go_email_invitations set identification_hash=null where email=address;
    delete from public.go_web_temporary_codes where email=address;
    insert into public.audit_logs(actor,action) values(auth.uid(),'match_invitation_phone');
  end if;
end;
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
      and not exists(select 1 from public.go_web_invite_phones p
        where p.email=i.email and p.invite_hash=i.identification_hash)
      and c.code_hash=encode(sha256(convert_to(p_code,'UTF8')),'hex');
  if not found then raise exception 'invalid_temporary_code'; end if;
  delete from public.go_web_temporary_codes where email=address;
  insert into public.audit_logs(actor,action) values(auth.uid(),'complete_temporary_invitation');
end;
$$;

revoke all on function public.go_web_admin_invite_phone(text,text,text,text),public.go_web_my_invite_phone(),
  public.go_web_confirm_invite_phone(text,text,boolean) from public,anon,authenticated;
grant execute on function public.go_web_admin_invite_phone(text,text,text,text),public.go_web_my_invite_phone(),
  public.go_web_confirm_invite_phone(text,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
