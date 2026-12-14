begin;
create or replace function public.go_verified_models() returns setof public.go_model_checks language sql stable security definer set search_path='' as $$
 select h.* from public.go_model_checks h join public.model_registry m on lower(h.provider)=lower(m.provider) and h.model_id=m.id
 where m.control_published and m.enabled and m.free_verified and m.retired_at is null and h.healthy and h.checked_at>now()-interval '48 hours'
 and exists(select 1 from public.user_roles r where r.user_id=auth.uid() and not r.suspended)
 and (not (m.control_vip_only or h.vip_only) or public.go_member_service_access()) order by h.provider,h.label;
$$;
revoke all on function public.go_verified_models() from public,anon;
grant execute on function public.go_verified_models() to authenticated;
notify pgrst,'reload schema';
commit;
