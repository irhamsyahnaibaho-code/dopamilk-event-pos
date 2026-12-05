-- =====================================================================
-- MIGRASI: sistem terintegrasi (multi-lokasi, stok, belanja, keuangan)
-- Jalankan SEKALI di Supabase > SQL Editor > New query > Run.
-- Aman dijalankan berulang. Data lama tetap utuh (sesi lama = "Event tenant").
--
-- PENTING: ganti EMAIL_ADMIN@gmail.com di bagian 6 dengan email login
-- akun owner/admin (boleh lebih dari satu baris).
-- =====================================================================

-- 0) kolom dari fitur sebelumnya (kalau belum ada)
alter table public.order_items
  add column if not exists payment text not null default 'cash' check (payment in ('cash', 'qris'));
alter table public.order_items
  add column if not exists discount_pct    integer not null default 0 check (discount_pct between 0 and 100),
  add column if not exists discount_amount integer not null default 0 check (discount_amount >= 0),
  add column if not exists discount_label  text;

-- 1) Sesi pencatatan: jenis (event/mitra/outlet), lokasi, dan daftar harga
alter table public.events
  add column if not exists kind     text not null default 'event' check (kind in ('event', 'mitra', 'outlet')),
  add column if not exists location text,
  add column if not exists tier     text not null default 'event';

-- 2) Daftar admin (owner/manajer). Hanya admin yang bisa lihat keuangan, stok, belanja.
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
drop policy if exists "admins_read_self" on public.admins;
create policy "admins_read_self" on public.admins for select to authenticated using (user_id = auth.uid());
grant select on public.admins to authenticated;
revoke all on public.admins from anon;

create or replace function public.dopa_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.dopa_is_admin() from public, anon;
grant execute on function public.dopa_is_admin() to authenticated;

-- 3) Belanja harian (purchasing). qty dalam satuan bahan (gr/ml/pcs), total = harga total (Rp)
create table if not exists public.purchases (
  id          uuid primary key,
  buy_date    date        not null,
  material    text        not null,
  qty         numeric     not null check (qty > 0),
  total       numeric     not null check (total >= 0),
  note        text,
  deleted     boolean     not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists purchases_date_idx on public.purchases (buy_date);

-- 4) Hitung stok fisik (stok awal / opname). qty = jumlah fisik saat itu
create table if not exists public.stock_adjustments (
  id          uuid primary key,
  material    text        not null,
  kind        text        not null default 'hitung' check (kind in ('hitung', 'koreksi')),
  qty         numeric     not null,
  note        text,
  deleted     boolean     not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 5) Pengaturan keuangan (modal investor, %, biaya tetap, dll)
create table if not exists public.settings (
  id          text primary key,
  value       jsonb       not null default '{}'::jsonb,
  deleted     boolean     not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- updated_at diisi jam server
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
drop trigger if exists purchases_set_updated on public.purchases;
drop trigger if exists stock_adjustments_set_updated on public.stock_adjustments;
drop trigger if exists settings_set_updated on public.settings;
create trigger purchases_set_updated before insert or update on public.purchases for each row execute function public.set_updated_at();
create trigger stock_adjustments_set_updated before insert or update on public.stock_adjustments for each row execute function public.set_updated_at();
create trigger settings_set_updated before insert or update on public.settings for each row execute function public.set_updated_at();

-- Keamanan: belanja & stok untuk tim, pengaturan keuangan HANYA admin
alter table public.purchases enable row level security;
alter table public.stock_adjustments enable row level security;
alter table public.settings enable row level security;
drop policy if exists "purchases_admin" on public.purchases;
drop policy if exists "stock_adjustments_admin" on public.stock_adjustments;
drop policy if exists "settings_admin" on public.settings;
-- (belanja & stok untuk semua akun login; pengaturan keuangan khusus admin -> lihat migrate_akses_tim.sql)
create policy "purchases_admin" on public.purchases for all to authenticated using (true) with check (true);
create policy "stock_adjustments_admin" on public.stock_adjustments for all to authenticated using (true) with check (true);
create policy "settings_admin" on public.settings for select to authenticated using (id = 'stock' or public.dopa_is_admin());
drop policy if exists "settings_write" on public.settings;
create policy "settings_write" on public.settings for all to authenticated using (public.dopa_is_admin()) with check (public.dopa_is_admin());
grant select, insert, update, delete on public.purchases, public.stock_adjustments, public.settings to authenticated;
revoke all on public.purchases, public.stock_adjustments, public.settings from anon;

-- Realtime untuk tabel baru
do $$
declare t text;
begin
  foreach t in array array['purchases', 'stock_adjustments', 'settings'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 6) Jadikan akun owner sebagai admin. GANTI emailnya. Tambah baris lain untuk manajer.
insert into public.admins (user_id, email)
select id, email from auth.users where lower(email) in (lower('EMAIL_ADMIN@gmail.com'))
on conflict (user_id) do nothing;

-- Cek hasilnya: harus muncul email admin di sini
select email from public.admins;
