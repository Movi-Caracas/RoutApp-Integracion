do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'totem_kiosk') then
        create role totem_kiosk nologin;
    end if;
end
$$;

grant usage on schema public to totem_kiosk;
grant select on public.kiosks, public.ad_catalog, public.fare_profiles, public.fare_rules, public.fx_rates to totem_kiosk;
grant insert on public.sessions, public.ad_impressions, public.ad_touches, public.accessibility_profiles, public.vision_events, public.audit_logs, public.security_alerts to totem_kiosk;
grant update on public.sessions, public.accessibility_profiles to totem_kiosk;

alter table public.kiosks enable row level security;
alter table public.ad_catalog enable row level security;
alter table public.sessions enable row level security;
alter table public.ad_impressions enable row level security;
alter table public.ad_touches enable row level security;
alter table public.fare_profiles enable row level security;
alter table public.fare_rules enable row level security;
alter table public.fx_rates enable row level security;
alter table public.accessibility_profiles enable row level security;
alter table public.vision_events enable row level security;
alter table public.audit_logs enable row level security;
alter table public.security_alerts enable row level security;

create policy service_full_kiosks on public.kiosks to service_role using (true) with check (true);
create policy service_full_ads on public.ad_catalog to service_role using (true) with check (true);
create policy service_full_sessions on public.sessions to service_role using (true) with check (true);
create policy service_full_impressions on public.ad_impressions to service_role using (true) with check (true);
create policy service_full_touches on public.ad_touches to service_role using (true) with check (true);
create policy service_full_fare_profiles on public.fare_profiles to service_role using (true) with check (true);
create policy service_full_fare_rules on public.fare_rules to service_role using (true) with check (true);
create policy service_full_fx on public.fx_rates to service_role using (true) with check (true);
create policy service_full_accessibility on public.accessibility_profiles to service_role using (true) with check (true);
create policy service_full_vision on public.vision_events to service_role using (true) with check (true);
create policy service_full_audit on public.audit_logs to service_role using (true) with check (true);
create policy service_full_alerts on public.security_alerts to service_role using (true) with check (true);

create policy kiosk_read_kiosks on public.kiosks to totem_kiosk using (active = true);
create policy kiosk_read_ads on public.ad_catalog to totem_kiosk using (active = true);
create policy kiosk_read_fare_profiles on public.fare_profiles to totem_kiosk using (active = true);
create policy kiosk_read_fare_rules on public.fare_rules to totem_kiosk using (active = true);
create policy kiosk_read_fx on public.fx_rates to totem_kiosk using (true);
create policy kiosk_write_sessions on public.sessions to totem_kiosk for insert with check (true);
create policy kiosk_update_sessions on public.sessions to totem_kiosk for update using (true) with check (true);
create policy kiosk_write_impressions on public.ad_impressions to totem_kiosk for insert with check (true);
create policy kiosk_write_touches on public.ad_touches to totem_kiosk for insert with check (true);
create policy kiosk_write_accessibility on public.accessibility_profiles to totem_kiosk for insert with check (true);
create policy kiosk_update_accessibility on public.accessibility_profiles to totem_kiosk for update using (true) with check (true);
create policy kiosk_write_vision on public.vision_events to totem_kiosk for insert with check (true);
create policy kiosk_write_audit on public.audit_logs to totem_kiosk for insert with check (true);
create policy kiosk_write_alerts on public.security_alerts to totem_kiosk for insert with check (true);

create policy anon_read_ads on public.ad_catalog to anon using (active = true);
