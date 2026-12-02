create extension if not exists pgcrypto;

create table if not exists public.kiosks (
    id uuid primary key default gen_random_uuid(),
    code text not null unique,
    location text not null check (location in ('caracas', 'chacao')),
    label text not null,
    router_identifier text,
    config jsonb not null default '{}'::jsonb,
    active boolean not null default true,
    created_at timestamptz not null default now()
);

create table if not exists public.ad_catalog (
    id uuid primary key default gen_random_uuid(),
    kiosk_location text check (kiosk_location in ('caracas', 'chacao')),
    category text not null,
    title text not null,
    body text not null default '',
    asset_path text,
    vertical boolean not null default true,
    weight integer not null default 1 check (weight between 1 and 100),
    active boolean not null default true,
    valid_from timestamptz not null default now(),
    valid_to timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists idx_ad_catalog_location on public.ad_catalog (kiosk_location, active);
create index if not exists idx_ad_catalog_category on public.ad_catalog (category, active);

create table if not exists public.sessions (
    id uuid primary key default gen_random_uuid(),
    session_token text not null unique,
    kiosk_id uuid not null references public.kiosks (id),
    consent_given boolean not null default false,
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    closed_reason text
);

create index if not exists idx_sessions_kiosk_time on public.sessions (kiosk_id, started_at desc);

create table if not exists public.ad_impressions (
    id bigserial primary key,
    kiosk_id uuid not null references public.kiosks (id),
    ad_id uuid not null references public.ad_catalog (id),
    session_token text,
    location text not null,
    reason text not null default 'inactivity',
    shown_at timestamptz not null default now()
);

create index if not exists idx_ad_impressions_time on public.ad_impressions (shown_at desc);
create index if not exists idx_ad_impressions_kiosk on public.ad_impressions (kiosk_id, shown_at desc);

create table if not exists public.ad_touches (
    id bigserial primary key,
    kiosk_id uuid not null references public.kiosks (id),
    ad_id uuid not null references public.ad_catalog (id),
    session_token text,
    location text not null,
    touched_at timestamptz not null default now()
);

create index if not exists idx_ad_touches_time on public.ad_touches (touched_at desc);
create index if not exists idx_ad_touches_session on public.ad_touches (session_token, touched_at desc);

create table if not exists public.fare_profiles (
    code text primary key,
    label text not null,
    active boolean not null default true,
    updated_at timestamptz not null default now()
);

create table if not exists public.fare_rules (
    id uuid primary key default gen_random_uuid(),
    profile_code text not null references public.fare_profiles (code),
    zone_origin text not null,
    zone_destination text not null,
    formula_key text not null,
    params jsonb not null default '{}'::jsonb,
    version integer not null default 1,
    active boolean not null default true,
    updated_at timestamptz not null default now(),
    constraint uq_fare_rule_version unique (profile_code, zone_origin, zone_destination, version)
);

create index if not exists idx_fare_rules_active on public.fare_rules (profile_code, zone_origin, zone_destination, active);

create table if not exists public.fx_rates (
    id bigserial primary key,
    currency text not null,
    rate numeric(20, 6) not null check (rate > 0),
    source text not null default 'bcv-gateway',
    stale boolean not null default false,
    fetched_at timestamptz not null default now()
);

create index if not exists idx_fx_rates_currency_time on public.fx_rates (currency, fetched_at desc);

create table if not exists public.accessibility_profiles (
    id uuid primary key default gen_random_uuid(),
    session_token text not null,
    high_contrast boolean not null default false,
    screen_reader boolean not null default false,
    voice_navigation boolean not null default false,
    motor_target_px integer not null default 96 check (motor_target_px between 48 and 320),
    dwell_ms integer not null default 0 check (dwell_ms between 0 and 3000),
    font_scale numeric(4, 2) not null default 1.00 check (font_scale between 0.80 and 2.00),
    updated_at timestamptz not null default now()
);

create index if not exists idx_accessibility_session on public.accessibility_profiles (session_token, updated_at desc);

create table if not exists public.vision_events (
    id bigserial primary key,
    kiosk_id uuid not null references public.kiosks (id),
    session_token text,
    window_start timestamptz not null,
    window_end timestamptz not null,
    person_count integer not null default 0 check (person_count >= 0),
    age_band text,
    movement text,
    ad_category text,
    created_at timestamptz not null default now()
);

create index if not exists idx_vision_window on public.vision_events (window_start, window_end);
create index if not exists idx_vision_kiosk on public.vision_events (kiosk_id, window_start desc);

create table if not exists public.audit_logs (
    id bigserial primary key,
    kiosk_id uuid references public.kiosks (id),
    event_type text not null,
    payload jsonb not null default '{}'::jsonb,
    prev_hash text not null,
    hash text not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_audit_time on public.audit_logs (created_at desc);

create table if not exists public.security_alerts (
    id uuid primary key default gen_random_uuid(),
    kiosk_id uuid references public.kiosks (id),
    severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
    attacker_ip inet,
    attacker_mac text,
    user_agent text,
    vector text not null,
    action text not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_security_alerts_time on public.security_alerts (created_at desc);
