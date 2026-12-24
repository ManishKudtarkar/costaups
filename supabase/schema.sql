-- ============================================================================
-- Decoupled Two-App Architecture: Supabase Schema, Hardened RLS & Storage
-- Run this entire script in the Supabase SQL Editor (Project -> SQL Editor).
-- ============================================================================

-- 1. Extensions
create extension if not exists pgcrypto;

-- 2. Shared helper trigger to keep updated_at current
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 3. Products table
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  category text not null default 'General',
  price numeric(12, 2) null check (price is null or price >= 0),
  description text not null default '',
  image_url text not null default '',
  specs jsonb not null default '{}'::jsonb check (jsonb_typeof(specs) = 'object'),
  is_published boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_products_published_created
  on public.products (is_published, created_at desc);

create index if not exists idx_products_category
  on public.products (category);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- 4. Site data table (editable homepage & global content)
create table if not exists public.site_data (
  key text primary key check (char_length(trim(key)) > 0),
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_site_data_updated_at on public.site_data;
create trigger trg_site_data_updated_at
  before update on public.site_data
  for each row execute function public.set_updated_at();

-- Seed default site_data rows (safe to re-run)
insert into public.site_data (key, value)
values
  (
    'hero',
    jsonb_build_object(
      'eyebrow', 'Industrial & Commercial Power',
      'title', 'Reliable power systems built for uptime.',
      'subtitle', 'Explore UPS systems, SMF VRLA and tubular batteries, inverters, and voltage stabilizers backed by technical selection support.',
      'cta_label', 'Browse Catalog',
      'cta_href', '/products'
    )
  ),
  (
    'announcement',
    jsonb_build_object(
      'enabled', false,
      'text', 'New industrial UPS and battery stock available for immediate dispatch.',
      'href', '/products'
    )
  ),
  (
    'contact',
    jsonb_build_object(
      'brand_name', 'Costa Power',
      'email', 'sales@costaups.com',
      'phone', '+91 98207 10392',
      'address', '209, 2nd Floor, Infinity Business Park, MIDC Phase 1, Dombivli East, Thane 421203',
      'footer_note', 'Supply, installation, and maintenance enquiries handled across India.'
    )
  )
on conflict (key) do nothing;

-- ============================================================================
-- 5. Row Level Security (RLS) — Role-Based Admin Authorization
--
-- IMPORTANT SECURITY NOTES:
-- 1. Never use `user_metadata` for authorization (users can edit it).
--    We check `app_metadata ->> 'role' = 'admin'`, which only admins/service
--    SQL can modify inside `auth.users.raw_app_meta_data`.
-- 2. In Supabase Dashboard -> Authentication -> Providers -> Email,
--    disable "Allow new users to sign up".
-- 3. Grant the admin role to your created admin user by running:
--
--    update auth.users
--    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
--    where email = 'admin@yourdomain.com';
--
--    (The user must sign out and sign back in to receive the updated JWT.)
-- ============================================================================

alter table public.products enable row level security;
alter table public.site_data enable row level security;

-- Drop existing policies so script is idempotent
drop policy if exists "Public can read published products" on public.products;
drop policy if exists "Authenticated admins can select all products" on public.products;
drop policy if exists "Authenticated admins can insert products" on public.products;
drop policy if exists "Authenticated admins can update products" on public.products;
drop policy if exists "Authenticated admins can delete products" on public.products;

-- Products: anon strictly read-only on published rows
create policy "Public can read published products"
  on public.products
  for select
  to anon
  using (is_published = true);

-- Products: authenticated users with app_metadata.role = 'admin' have full CRUD
-- (Non-admin authenticated users can only view published products.)
create policy "Authenticated admins can select all products"
  on public.products
  for select
  to authenticated
  using (
    is_published = true
    or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Authenticated admins can insert products"
  on public.products
  for insert
  to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

create policy "Authenticated admins can update products"
  on public.products
  for update
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

create policy "Authenticated admins can delete products"
  on public.products
  for delete
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

-- Site data policies
drop policy if exists "Public can read site data" on public.site_data;
drop policy if exists "Authenticated admins can manage site data" on public.site_data;
drop policy if exists "Authenticated admins can insert site data" on public.site_data;
drop policy if exists "Authenticated admins can update site data" on public.site_data;
drop policy if exists "Authenticated admins can delete site data" on public.site_data;

create policy "Public can read site data"
  on public.site_data
  for select
  to anon, authenticated
  using (true);

create policy "Authenticated admins can insert site data"
  on public.site_data
  for insert
  to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

create policy "Authenticated admins can update site data"
  on public.site_data
  for update
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

create policy "Authenticated admins can delete site data"
  on public.site_data
  for delete
  to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

-- Explicit SQL grants (separate from RLS; required for Data API exposure)
revoke insert, update, delete on public.products from anon;
revoke insert, update, delete on public.site_data from anon;
grant select on public.products to anon;
grant select on public.site_data to anon;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.site_data to authenticated;

-- ============================================================================
-- 6. Storage Bucket & Policies: product-images
--    Note: Storage upsert requires SELECT + INSERT + UPDATE policies.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MB max per image
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read product images" on storage.objects;
drop policy if exists "Authenticated admins can upload product images" on storage.objects;
drop policy if exists "Authenticated admins can update product images" on storage.objects;
drop policy if exists "Authenticated admins can delete product images" on storage.objects;

create policy "Public can read product images"
  on storage.objects
  for select
  to public
  using (bucket_id = 'product-images');

create policy "Authenticated admins can upload product images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Authenticated admins can update product images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  )
  with check (
    bucket_id = 'product-images'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Authenticated admins can delete product images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );
