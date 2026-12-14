begin;
-- All privileged mutations are routed through the primary-owner gate.
create or replace function public.go_control_require() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.go_owner_vip() or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then
  raise exception 'primary_owner_required';
 end if;
 if exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified') and coalesce(auth.jwt()->>'aal','aal1')<>'aal2' then raise exception 'mfa_required'; end if;
end; $$;
revoke all on function public.go_control_require() from public,anon,authenticated;

create table public.go_control_events (
 audience text primary key, revision bigint not null default 1, changed_at timestamptz not null default now()
);
alter table public.go_control_events enable row level security;
revoke all on public.go_control_events from public,anon,authenticated;
grant select on public.go_control_events to authenticated;
create policy control_events_read on public.go_control_events for select to authenticated
using (audience='global' or audience=auth.uid()::text or public.go_owner_vip());
insert into public.go_control_events(audience) values ('global');
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and
 not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='go_control_events') then
  alter publication supabase_realtime add table public.go_control_events;
 end if;
end $$;
create function public.go_control_touch(p_audience text) returns void
language sql security definer set search_path='' as $$
 insert into public.go_control_events(audience) values(p_audience)
 on conflict(audience) do update set revision=public.go_control_events.revision+1,changed_at=now();
$$;
revoke all on function public.go_control_touch(text) from public,anon,authenticated;
create function public.go_control_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare who text;
begin
 if tg_argv[0]='global' then perform public.go_control_touch('global');
 else
  who:=case when tg_op='DELETE' then to_jsonb(old)->>tg_argv[0] else to_jsonb(new)->>tg_argv[0] end;
  if who is not null then perform public.go_control_touch(who); end if;
  perform public.go_control_touch('admin');
 end if;
 return null;
end; $$;
revoke all on function public.go_control_changed() from public,anon,authenticated;
create trigger control_model_sync after insert or update or delete on public.model_registry for each row execute function public.go_control_changed('global');
create trigger control_modelcheck_sync after insert or update or delete on public.go_model_checks for each row execute function public.go_control_changed('global');
create trigger control_role_sync after insert or update or delete on public.user_roles for each row execute function public.go_control_changed('user_id');
create trigger control_quota_sync after insert or update or delete on public.user_quotas for each row execute function public.go_control_changed('user_id');
create trigger control_vip_sync after insert or update or delete on public.go_member_vip for each row execute function public.go_control_changed('user_id');
create trigger control_access_sync after insert or update or delete on public.access_requests for each row execute function public.go_control_changed('user_id');
create trigger control_device_request_sync after insert or update or delete on public.go_device_requests for each row execute function public.go_control_changed('user_id');
create trigger control_pub_sync after insert or update or delete on public.go_social_publications for each row execute function public.go_control_changed('user_id');
create trigger control_support_sync after insert or update or delete on public.go_support_requests for each row execute function public.go_control_changed('user_id');
create trigger control_release_sync after insert or update or delete on public.go_release_manifest for each row execute function public.go_control_changed('global');

-- A revoked device is never removed from the account history or silently re-authorized.
create table private.go_control_device_deny(device_id text primary key, user_id uuid not null references auth.users(id), revoked_at timestamptz not null default now());
alter table private.go_control_device_deny enable row level security;
revoke all on private.go_control_device_deny from public,anon,authenticated;
create table private.go_control_device_info(device_id text not null,user_id uuid not null references auth.users(id) on delete cascade,
 version text, label text, last_seen timestamptz not null default now(),primary key(user_id,device_id));
alter table private.go_control_device_info enable row level security;
revoke all on private.go_control_device_info from public,anon,authenticated;
create or replace function public.go_device_authorized(p_device text)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from private.go_control_device_deny d where d.device_id=p_device and d.user_id=auth.uid()) and (
 exists(select 1 from public.go_device_binding b join auth.users u on u.id=b.user_id join public.user_roles r on r.user_id=b.user_id
 where b.user_id=auth.uid() and b.device_id=p_device and not r.suspended and (
 (u.phone_confirmed_at is not null and b.phone='+'||ltrim(u.phone,'+')) or
 (r.role='owner' and exists(select 1 from public.go_owner_admission a where a.user_id=b.user_id and a.phone=b.phone and a.identification=b.identification)) or
 exists(select 1 from public.go_device_requests d where d.user_id=b.user_id and d.device_id=b.device_id and d.phone=b.phone and d.identification=b.identification and d.manual_review and d.status='approved')))
 or exists(select 1 from public.go_email_device_binding b join public.user_roles r on r.user_id=b.user_id where b.user_id=auth.uid() and b.device_id=p_device and not r.suspended)
 or exists(select 1 from private.go_primary_owner_devices d join public.user_roles r on r.user_id=d.user_id join auth.users u on u.id=d.user_id
 where d.user_id=auth.uid() and d.device_id=p_device and r.role='owner' and r.is_primary and not r.suspended and u.email_confirmed_at is not null));
$$;
create function public.go_control_heartbeat(p_device text,p_version text,p_label text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.go_device_authorized(p_device) then return false; end if;
 insert into private.go_control_device_info(device_id,user_id,version,label) values(p_device,auth.uid(),left(p_version,32),left(p_label,100))
 on conflict(user_id,device_id) do update set version=excluded.version,label=excluded.label,last_seen=now();
 return true;
end; $$;
-- Public signup requests still require confirmed email and manual admission.
create table public.go_control_enrollments(user_id uuid primary key references auth.users(id) on delete cascade,device_id text not null check(device_id~'^[0-9a-f]{64}$'),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),requested_at timestamptz not null default now());
alter table public.go_control_enrollments enable row level security;
revoke all on public.go_control_enrollments from public,anon,authenticated;
create trigger control_enroll_sync after insert or update or delete on public.go_control_enrollments for each row execute function public.go_control_changed('user_id');
create function public.go_control_request_access(p_device text) returns text language plpgsql security definer set search_path='' as $$
declare result text;
begin
 if auth.uid() is null or p_device is null or p_device!~'^[0-9a-f]{64}$' or not exists(select 1 from auth.users u join public.user_roles r on r.user_id=u.id where u.id=auth.uid() and u.email_confirmed_at is not null and r.role='user' and not r.suspended) then raise exception 'verified_email_required'; end if;
 if public.go_device_authorized(p_device) then return 'approved'; end if;
 insert into public.go_control_enrollments(user_id,device_id) values(auth.uid(),p_device)
 on conflict(user_id) do update set device_id=excluded.device_id,status='pending',requested_at=now()
 where public.go_control_enrollments.status='rejected' and public.go_control_enrollments.requested_at<now()-interval '1 day';
 select status into result from public.go_control_enrollments where user_id=auth.uid();
 return result;
end; $$;
-- Email-invited users can request VIP just like phone-verified users.
create or replace function public.go_request_member_vip() returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.user_roles where user_id=auth.uid() and role='user' and not suspended)
 or not (exists(select 1 from public.go_device_binding where user_id=auth.uid()) or exists(select 1 from public.go_email_device_binding where user_id=auth.uid())) then raise exception 'approved_member_only'; end if;
 insert into public.go_member_vip(user_id,status) values(auth.uid(),'pending')
 on conflict(user_id) do update set status='pending',added_quota=0,expires_at=null,requested_at=now(),decided_by=null
 where go_member_vip.status='rejected' or (go_member_vip.status='approved' and go_member_vip.expires_at<=now());
end; $$;

-- Backup assignments only contain the encrypted MFM packet. No encryption password is stored.
create table public.go_control_backups(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 object_path text unique not null, name text not null, size_bytes bigint not null check(size_bytes between 1 and 33554432),
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),revoked boolean not null default false);
alter table public.go_control_backups enable row level security;
revoke all on public.go_control_backups from public,anon,authenticated;
create trigger control_backup_sync after insert or update or delete on public.go_control_backups for each row execute function public.go_control_changed('user_id');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('go-control-backups','go-control-backups',false,33554432,array['application/json','application/octet-stream']) on conflict(id) do nothing;
create function public.go_control_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select public.go_owner_vip() and exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) and (coalesce(auth.jwt()->>'aal','aal1')='aal2' or not exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified'));
$$;
revoke all on function public.go_control_is_admin() from public,anon;
grant execute on function public.go_control_is_admin() to authenticated;
create policy control_backup_upload on storage.objects for insert to authenticated with check(
 bucket_id='go-control-backups' and public.go_control_is_admin() and name~'^[0-9a-f-]{36}/[0-9a-f-]{36}\.mfm$');
create function public.go_control_backup_can_read(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.go_control_backups b join public.user_roles r on r.user_id=b.user_id
 where b.user_id=auth.uid() and b.object_path=p_path and not b.revoked and not r.suspended);
$$;
revoke all on function public.go_control_backup_can_read(text) from public,anon;
grant execute on function public.go_control_backup_can_read(text) to authenticated;
create policy control_backup_recipient_read on storage.objects for select to authenticated
using(bucket_id='go-control-backups' and public.go_control_backup_can_read(name));
create function public.go_control_my_backups() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'path',b.object_path,'size',b.size_bytes,'created_at',b.created_at) order by b.created_at desc),'[]')
 from public.go_control_backups b join public.user_roles r on r.user_id=b.user_id where b.user_id=auth.uid() and not b.revoked and not r.suspended;
$$;

-- Public APK assets can be uploaded by the verified primary owner. The
-- dashboard explicitly labels these assets public even before listing.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('go-public-apks','go-public-apks',true,52428800,array['application/vnd.android.package-archive','application/octet-stream'])
on conflict(id) do nothing;
create policy control_apk_upload on storage.objects for insert to authenticated
with check(bucket_id='go-public-apks' and public.go_control_is_admin() and name~'^[0-9a-f-]{36}/[A-Za-z0-9._-]+[.]apk$');

-- Public downloads are derived only from published release metadata; secrets and private rows are excluded.
alter table public.go_release_manifest add column if not exists notes text not null default '';
alter table public.go_release_manifest add column if not exists sha256 text;
alter table public.go_release_manifest add column if not exists build integer not null default 0;
alter table public.go_release_manifest add column if not exists listed boolean not null default false;
create or replace function public.go_available_releases() returns setof public.go_release_manifest language sql stable security definer set search_path='' as $$
 select r.* from public.go_release_manifest r where auth.uid() is not null and r.listed and
 (r.public_at<=now() or (r.vip_at<=now() and public.go_member_service_access())) order by r.build desc,r.public_at desc limit 10;
$$;
insert into public.app_settings(key,value) values('control_downloads','{"title":"GO~FREE","description":"تطبيق الذكاء الاصطناعي المجاني","enabled":true}'),('control_features','{"manus":true,"muse":true,"flow":true,"office":true,"repository":true,"publish":true}')
on conflict(key) do nothing;
create trigger control_settings_sync after insert or update or delete on public.app_settings for each row execute function public.go_control_changed('global');
create function public.go_control_public_downloads() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('settings',(select value from public.app_settings where key='control_downloads'),
 'releases',coalesce((select jsonb_agg(to_jsonb(r) order by build desc,public_at desc) from (select version,release_url,notes,sha256,build,public_at
 from public.go_release_manifest where listed and public_at<=now() order by build desc,public_at desc limit 20) r),'[]'));
$$;
create function public.go_control_config() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('features',(select value from public.app_settings where key='control_features'),
 'revision',(select max(changed_at) from public.go_control_events where audience in ('global',auth.uid()::text)))
 where auth.uid() is not null;
$$;
alter table public.model_registry add column if not exists control_published boolean not null default false;
alter table public.model_registry add column if not exists control_vip_only boolean not null default false;
create function public.go_control_catalog() returns table(provider text,model_id text,label text,category text,enabled boolean,healthy boolean,checked_at timestamptz,outputs text[],retired boolean,free_verified boolean)
 language sql stable security definer set search_path='' as $$
 select m.provider,m.id,m.label,m.category,m.enabled,h.healthy,h.checked_at,coalesce(h.outputs,array[case when m.category='cartoon' then 'image' when m.category='animation' then 'video' when m.category='tracking' then 'text' else m.category end]),m.retired_at is not null,m.free_verified
 from public.model_registry m left join public.go_model_checks h on lower(h.provider)=lower(m.provider) and h.model_id=m.id
 where m.control_published and m.enabled and m.free_verified and m.retired_at is null
 and exists(select 1 from public.user_roles r where r.user_id=auth.uid() and not r.suspended)
 and (not (m.control_vip_only or coalesce(h.vip_only,false)) or public.go_member_service_access());
$$;
create function public.go_control_read(p_section text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform public.go_control_require();
 case p_section
 when 'overview' then
  select jsonb_build_object('users',(select count(*) from public.user_roles),
   'active_users',(select count(*) from public.user_roles where not suspended),
   'vip',(select count(*) from public.go_member_vip where status='approved' and expires_at>now()),
   'pending_vip',(select count(*) from public.go_member_vip where status='pending'),
   'models',(select count(*) from public.model_registry where control_published and enabled and free_verified and retired_at is null),
   'healthy',(select count(*) from public.go_model_checks where healthy and checked_at>now()-interval '48 hours'),
   'publications',(select count(*) from public.go_social_publications),'failed_publications',(select count(*) from public.go_social_publications where status='failed'),
   'pending_requests',(select count(*) from public.go_control_enrollments where status='pending')+(select count(*) from public.go_device_requests where status='pending')+(select count(*) from public.access_requests where status='pending'),
   'devices',(select count(*) from (select device_id from public.go_device_binding union select device_id from public.go_email_device_binding union select device_id from private.go_primary_owner_devices) d),
   'usage',(select coalesce(sum(used),0) from public.user_quotas),
   'daily_usage',coalesce((select jsonb_agg(to_jsonb(x) order by x."day") from (select created_at::date as "day",count(*) operations from public.usage_events where created_at>=now()-interval '30 days' group by 1) x),'[]'),
   'social',coalesce((select jsonb_agg(to_jsonb(x)) from (select provider,status,count(*) total from public.go_social_publications group by provider,status) x),'[]')) into result;
 when 'users' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select u.id,u.email,r.role,r.is_primary,r.suspended,u.email_confirmed_at is not null as verified,coalesce(q.operation_limit,0) operation_limit,coalesce(q.used,0) used, v.status vip_status,v.expires_at
  from public.user_roles r join auth.users u on u.id=r.user_id left join public.user_quotas q on q.user_id=r.user_id left join public.go_member_vip v on v.user_id=r.user_id order by u.email limit 1000) x;
 when 'models' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select m.id,m.provider,m.label,m.category,m.free_verified,m.enabled,m.control_published,m.control_vip_only,m.retired_at,h.healthy,h.checked_at,h.vip_only
  from public.model_registry m left join public.go_model_checks h on lower(h.provider)=lower(m.provider) and h.model_id=m.id order by m.control_published desc,m.label limit 2000) x;
 when 'vip' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select v.user_id,u.email,v.status,v.added_quota,v.requested_at,v.expires_at from public.go_member_vip v join auth.users u on u.id=v.user_id order by (v.status='pending') desc,v.requested_at desc limit 500) x;
 when 'requests' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select e.user_id,u.email,e.device_id,e.requested_at,e.status from public.go_control_enrollments e join auth.users u on u.id=e.user_id order by (e.status='pending') desc,e.requested_at desc limit 300) x;
 when 'devices' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
  select d.user_id,d.device_id,u.email,r.role,r.is_primary,i.label,i.version,i.last_seen,(k.device_id is not null) revoked
  from (select user_id,device_id from public.go_device_binding union select user_id,device_id from public.go_email_device_binding union select user_id,device_id from private.go_primary_owner_devices) d
  join auth.users u on u.id=d.user_id join public.user_roles r on r.user_id=d.user_id left join private.go_control_device_info i on i.device_id=d.device_id and i.user_id=d.user_id
  left join private.go_control_device_deny k on k.device_id=d.device_id and k.user_id=d.user_id order by i.last_seen desc nulls last limit 1000) x;
 when 'social' then
  select jsonb_build_object('publications',coalesce((select jsonb_agg(to_jsonb(x)) from (select p.provider,p.title,p.status,p.updated_at,p.created_at,u.email
   from public.go_social_publications p join auth.users u on u.id=p.user_id order by p.created_at desc limit 500)x),'[]'),
   'connections',coalesce((select jsonb_agg(to_jsonb(x)) from (select provider,count(distinct user_id) connected_accounts from public.social_links where user_id is not null and connected group by provider)x),'[]')) into result;
 when 'releases' then select coalesce(jsonb_agg(to_jsonb(x) order by x.build desc,x.public_at desc),'[]') into result from public.go_release_manifest x;
 when 'backups' then select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select b.id,b.user_id,u.email,b.name,b.size_bytes,b.revoked,b.created_at from public.go_control_backups b join auth.users u on u.id=b.user_id order by b.created_at desc limit 500)x;
 when 'settings' then select jsonb_object_agg(key,value) into result from public.app_settings where key in ('control_downloads','control_features','maintenance');
 when 'support' then select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select s.id,s.user_id,u.email,s.message,s.priority,s.status,s.created_at from public.go_support_requests s join auth.users u on u.id=s.user_id order by (s.status='open') desc,s.priority desc,s.created_at desc limit 300)x;
 when 'audit' then select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select a.id,u.email,a.action,a.created_at from public.audit_logs a left join auth.users u on u.id=a.actor order by a.created_at desc limit 300)x;
 when 'library' then select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select r.user_id,u.email,count(*) as results from public.shared_results r join auth.users u on u.id=r.user_id group by r.user_id,u.email order by count(*) desc limit 500)x;
 else raise exception 'invalid_section';
 end case;
 return result;
end; $$;
create function public.go_control_change(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid; did text; ident text; path text; fname text; siz bigint; accepted boolean; ver text; dev text; who uuid; cfg jsonb; cat text; provider_name text;
begin
 perform public.go_control_require();
 case p_action
 when 'model_save' then
  ident:=btrim(p_data->>'id');provider_name:=btrim(p_data->>'provider');cat:=p_data->>'category';
  if ident is null or length(ident) not between 1 and 250 or provider_name is null or length(provider_name) not between 1 and 80 or cat is null or cat not in ('text','image','video','audio','animation','cartoon','tracking') or length(btrim(p_data->>'label')) not between 1 and 150 then raise exception 'invalid_model'; end if;
  accepted:=coalesce((p_data->>'enabled')::boolean,false);
  if accepted and not coalesce((p_data->>'free_verified')::boolean,false) then raise exception 'confirm_free_model'; end if;
  insert into public.model_registry(id,provider,label,category,free_verified,enabled,control_published,control_vip_only,retired_at)
  values(ident,provider_name,btrim(p_data->>'label'),cat,coalesce((p_data->>'free_verified')::boolean,false),accepted,true,coalesce((p_data->>'vip_only')::boolean,false),null)
  on conflict(id) do update set provider=excluded.provider,label=excluded.label,category=excluded.category,free_verified=excluded.free_verified,enabled=excluded.enabled,control_published=true,control_vip_only=excluded.control_vip_only,retired_at=null;
 when 'model_disable' then
  update public.model_registry set enabled=false,control_published=false,retired_at=now() where id=p_data->>'id';
  if not found then raise exception 'model_unavailable'; end if;
 when 'vip_decide' then
  perform public.go_decide_member_vip((p_data->>'user_id')::uuid,(p_data->>'approve')::boolean,coalesce((p_data->>'bonus')::int,0),coalesce((p_data->>'days')::int,30));
 when 'vip_revoke' then
  target:=(p_data->>'user_id')::uuid;
  update public.go_member_vip set status='rejected',expires_at=null,added_quota=0,decided_by=auth.uid() where user_id=target and status='approved';
  if not found then raise exception 'request_unavailable'; end if;
 when 'enroll_decide' then
  target:=(p_data->>'user_id')::uuid;accepted:=(p_data->>'approve')::boolean;
  select device_id into dev from public.go_control_enrollments where user_id=target and status='pending' for update;
  if not found or accepted is null then raise exception 'request_unavailable'; end if;
  if accepted then
   if exists(select 1 from public.go_device_binding where user_id=target or device_id=dev) or exists(select 1 from public.go_email_device_binding where user_id=target or device_id=dev)
   or exists(select 1 from private.go_primary_owner_devices where device_id=dev) then raise exception 'device_already_linked'; end if;
   insert into public.go_email_device_binding(user_id,device_id) values(target,dev);
   perform public.owner_set_quota(target,coalesce((p_data->>'quota')::int,0));
  end if;
  update public.go_control_enrollments set status=case when accepted then 'approved' else 'rejected' end where user_id=target;
  insert into public.go_notification_outbox(recipient_id,tab,event_id,title,body) values(target,'account','control-enrollment',case when accepted then 'تم تفعيل الحساب' else 'تم رفض الطلب' end,'افتح GO~FREE لمراجعة حسابك.');
 when 'device_revoke','device_restore' then
  target:=(p_data->>'user_id')::uuid;did:=p_data->>'device_id';
  if not exists(select 1 from public.go_device_binding where user_id=target and device_id=did union all select 1 from public.go_email_device_binding where user_id=target and device_id=did union all select 1 from private.go_primary_owner_devices where user_id=target and device_id=did) then raise exception 'device_unavailable'; end if;
  if p_action='device_revoke' then insert into private.go_control_device_deny(device_id,user_id) values(did,target) on conflict(device_id) do update set user_id=excluded.user_id,revoked_at=now();
  else delete from private.go_control_device_deny where user_id=target and device_id=did;end if;
  perform public.go_control_touch(target::text);perform public.go_control_touch('admin');
 when 'backup_assign' then
  target:=(p_data->>'user_id')::uuid;path:=p_data->>'path';fname:=left(btrim(p_data->>'name'),180);siz:=(p_data->>'size')::bigint;
  if path is null or path not like target::text||'/%' or path!~'^[0-9a-f-]{36}/[0-9a-f-]{36}\.mfm$' or fname is null or fname='' or siz is null or siz not between 1 and 33554432
  or not exists(select 1 from storage.objects o where o.bucket_id='go-control-backups' and o.name=path) or not exists(select 1 from public.user_roles where user_id=target) then raise exception 'invalid_backup'; end if;
  insert into public.go_control_backups(user_id,object_path,name,size_bytes,created_by) values(target,path,fname,siz,auth.uid());
  insert into public.go_notification_outbox(recipient_id,tab,event_id,title,body) values(target,'account','control-backup','نسخة احتياطية متاحة','افتح حسابك لاستعادة النسخة المشفرة المخصّصة لك.');
 when 'backup_revoke','backup_restore' then
  update public.go_control_backups set revoked=(p_action='backup_revoke') where id=(p_data->>'id')::uuid;
  if not found then raise exception 'backup_unavailable'; end if;
 when 'release_save' then
  ver:=p_data->>'version';
  if ver is null or ver!~'^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$' or coalesce(p_data->>'url','')!~'^https://[^[:space:]]+$' or (p_data->>'build')::integer<1 or
    (p_data->>'sha256' is not null and p_data->>'sha256'<>'' and p_data->>'sha256'!~'^[A-Fa-f0-9]{64}$') then raise exception 'invalid_release';end if;
  insert into public.go_release_manifest(version,release_url,vip_at,public_at,notes,sha256,build,listed)
  values(ver,p_data->>'url',(p_data->>'vip_at')::timestamptz,(p_data->>'public_at')::timestamptz,left(coalesce(p_data->>'notes',''),4000),nullif(p_data->>'sha256',''),(p_data->>'build')::integer,coalesce((p_data->>'listed')::boolean,false))
  on conflict(version) do update set release_url=excluded.release_url,vip_at=excluded.vip_at,public_at=excluded.public_at,notes=excluded.notes,sha256=excluded.sha256,build=excluded.build,listed=excluded.listed;
 when 'release_hide' then update public.go_release_manifest set listed=false where version=p_data->>'version';
 when 'downloads_save' then
  cfg:=jsonb_build_object('title',left(coalesce(p_data->>'title','GO~FREE'),120),'description',left(coalesce(p_data->>'description',''),1000),'enabled',coalesce((p_data->>'enabled')::boolean,false));
  update public.app_settings set value=cfg where key='control_downloads';
 when 'features_save' then
  cfg:=jsonb_build_object('manus',coalesce((p_data->>'manus')::boolean,true),'muse',coalesce((p_data->>'muse')::boolean,true),'flow',coalesce((p_data->>'flow')::boolean,true),'office',coalesce((p_data->>'office')::boolean,true),'repository',coalesce((p_data->>'repository')::boolean,true),'publish',coalesce((p_data->>'publish')::boolean,true));
  update public.app_settings set value=cfg where key='control_features';
 when 'support_close' then perform public.go_close_support((p_data->>'id')::bigint);
 else raise exception 'invalid_action';
 end case;
 insert into public.audit_logs(actor,action) values(auth.uid(),'control:'||p_action||':'||left(coalesce(p_data->>'id',p_data->>'user_id',p_data->>'version',''),250));
 return jsonb_build_object('ok',true);
end; $$;

revoke all on function public.go_control_heartbeat(text,text,text),public.go_control_request_access(text),public.go_control_my_backups(),public.go_control_config(),public.go_control_catalog(),public.go_control_read(text),public.go_control_change(text,jsonb),public.go_control_public_downloads() from public,anon,authenticated;
grant execute on function public.go_control_heartbeat(text,text,text),public.go_control_request_access(text),public.go_control_my_backups(),public.go_control_config(),public.go_control_catalog(),public.go_control_read(text),public.go_control_change(text,jsonb) to authenticated;
grant execute on function public.go_control_public_downloads() to anon,authenticated;
notify pgrst,'reload schema';
commit;
