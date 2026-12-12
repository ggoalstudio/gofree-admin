begin;

create or replace function public.go_web_admin_require()
returns void
language plpgsql stable security definer set search_path=''
as $$
begin
  if not public.go_owner_vip() or not exists (
    select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
  ) then raise exception 'primary_owner_required'; end if;
end;
$$;

create or replace function public.go_web_admin_dashboard(p_query text default '', p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare q text := lower(left(btrim(coalesce(p_query,'')),254));
begin
  perform public.go_web_admin_require();
  return jsonb_build_object(
    'accounts', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select u.id, u.email, u.email_confirmed_at is not null as verified, r.suspended,
          case when r.role='owner' and (r.is_primary or a.user_id is not null) then 'primary' else r.role end as role,
          greatest(coalesce(quota.operation_limit,0),0) as operation_limit,
          (a.user_id is not null or u.id=auth.uid()) as role_locked,
          (b.user_id is not null or e.user_id is not null) as device_active
        from public.user_roles r join auth.users u on u.id=r.user_id
        left join public.go_owner_admission a on a.user_id=u.id
        left join public.go_device_binding b on b.user_id=u.id
        left join public.go_email_device_binding e on e.user_id=u.id
        left join public.user_quotas quota on quota.user_id=u.id
        where q='' or strpos(lower(coalesce(u.email,'')),q)>0
        order by lower(u.email) nulls last, u.id
        limit 51 offset greatest(0,coalesce(p_offset,0))
      ) x
    ),'[]'::jsonb),
    'device_requests', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select d.id, u.email, d.phone, d.created_at from public.go_device_requests d
        join auth.users u on u.id=d.user_id
        where d.status='pending' and d.user_id<>auth.uid()
        order by d.created_at desc limit 100
      ) x
    ),'[]'::jsonb),
    'access_requests', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select a.id::text, u.email, a.phone, a.requested_at as created_at
        from public.access_requests a join auth.users u on u.id=a.user_id
        where a.status='pending' and a.user_id<>auth.uid()
        order by a.requested_at desc limit 100
      ) x
    ),'[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select i.email, i.member_role as role, i.expires_at, i.accepted_by is not null as accepted
        from public.go_email_invitations i order by i.expires_at desc limit 100
      ) x
    ),'[]'::jsonb)
  );
end;
$$;

create or replace function public.go_web_admin_invite(p_email text,p_role text)
returns void
language plpgsql security definer set search_path=''
as $$
declare approved_device text;
begin
  perform public.go_web_admin_require();
  select candidates.device_id into approved_device from (
    select device_id from public.go_email_device_binding where user_id=auth.uid()
    union all
    select device_id from public.go_device_binding where user_id=auth.uid()
  ) candidates where public.go_device_authorized(candidates.device_id) limit 1;
  if approved_device is null then raise exception 'owner_device_required'; end if;
  if exists (
    select 1 from auth.users u where lower(u.email)=lower(btrim(p_email))
      and (exists(select 1 from public.go_email_device_binding b where b.user_id=u.id)
        or exists(select 1 from public.go_device_binding b where b.user_id=u.id))
  ) then raise exception 'already_active'; end if;
  perform public.go_invite_account(p_email,p_role,null,approved_device);
end;
$$;

create or replace function public.go_web_admin_decide(p_kind text,p_id text,p_approve boolean)
returns void
language plpgsql security definer set search_path=''
as $$
begin
  perform public.go_web_admin_require();
  if p_approve is null then raise exception 'invalid_decision'; end if;
  if p_kind='device' then
    perform public.go_decide_device(p_id::uuid,p_approve);
  elsif p_kind='access' then
    perform 1 from public.access_requests where id=p_id::bigint and status='pending'
      and user_id<>auth.uid() for update;
    if not found then raise exception 'request_unavailable'; end if;
    perform public.owner_decide_request(p_id::bigint,p_approve);
  else
    raise exception 'invalid_decision';
  end if;
end;
$$;

create or replace function public.go_web_admin_update(p_user uuid,p_role text,p_suspended boolean,p_limit integer)
returns void
language plpgsql security definer set search_path=''
as $$
declare member public.user_roles; protected boolean; previous_role text;
begin
  perform public.go_web_admin_require();
  if p_user is null or p_user=auth.uid() then raise exception 'self_edit_forbidden'; end if;
  if p_role is null or p_role not in ('primary','owner','user') or p_suspended is null
    or p_limit is null or p_limit<0 then raise exception 'invalid_account_update'; end if;

  select * into member from public.user_roles where user_id=p_user for update;
  if not found then raise exception 'account_unavailable'; end if;
  protected := exists(select 1 from public.go_owner_admission where user_id=p_user);
  previous_role := case when member.role='owner' and (member.is_primary or protected)
    then 'primary' else member.role end;
  if protected and (p_role<>previous_role or p_suspended<>member.suspended) then
    raise exception 'protected_owner';
  end if;
  if p_role in ('owner','primary') and not exists(
    select 1 from auth.users where id=p_user and email_confirmed_at is not null
  ) then raise exception 'verified_email_required'; end if;

  update public.user_roles set role=case when p_role='user' then 'user' else 'owner' end,
    is_primary=(p_role='primary'), suspended=p_suspended where user_id=p_user;
  if p_role<>'primary' then perform public.owner_set_quota(p_user,p_limit); end if;
  insert into public.audit_logs(actor,action)
    values(auth.uid(),'web_account_update:'||p_user::text||':'||p_role||':'||p_suspended::text);
end;
$$;

revoke all on function public.go_web_admin_require(),public.go_web_admin_dashboard(text,integer),
  public.go_web_admin_invite(text,text),public.go_web_admin_decide(text,text,boolean),
  public.go_web_admin_update(uuid,text,boolean,integer) from public,anon,authenticated;
grant execute on function public.go_web_admin_dashboard(text,integer),public.go_web_admin_invite(text,text),
  public.go_web_admin_decide(text,text,boolean),public.go_web_admin_update(uuid,text,boolean,integer) to authenticated;
notify pgrst,'reload schema';
commit;
