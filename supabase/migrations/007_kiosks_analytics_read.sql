grant select on public.ad_impressions, public.ad_touches, public.sessions, public.vision_events to totem_kiosk;

drop policy if exists kiosk_read_impressions on public.ad_impressions;
create policy kiosk_read_impressions on public.ad_impressions to totem_kiosk using (true);

drop policy if exists kiosk_read_touches on public.ad_touches;
create policy kiosk_read_touches on public.ad_touches to totem_kiosk using (true);

drop policy if exists kiosk_read_sessions on public.sessions;
create policy kiosk_read_sessions on public.sessions to totem_kiosk using (true);

drop policy if exists kiosk_read_vision on public.vision_events;
create policy kiosk_read_vision on public.vision_events to totem_kiosk using (true);

create index if not exists idx_vision_events_kiosk_time on public.vision_events (kiosk_id, window_end desc);
create index if not exists idx_ad_impressions_kiosk_time on public.ad_impressions (kiosk_id, shown_at desc);
create index if not exists idx_ad_touches_kiosk_time on public.ad_touches (kiosk_id, touched_at desc);
