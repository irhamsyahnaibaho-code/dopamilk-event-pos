-- =====================================================================
-- MIGRASI: SOP purchasing (ROP per bahan & barang yang sedang dipesan)
-- Jalankan di project Supabase KASIR: SQL Editor > New query > paste ISI
-- file ini > Run. Aman diulang. Jalankan SEBELUM mengunggah kode baru.
-- =====================================================================

-- 1) Pesanan bahan yang sudah dikirim ke supplier tapi barangnya belum datang
create table if not exists public.purchase_orders (
  id          uuid primary key,
  material    text        not null,
  qty         numeric     not null check (qty > 0),
  jalur       text,
  order_date  date        not null,
  eta         date        not null,
  status      text        not null default 'dipesan' check (status in ('dipesan', 'diterima', 'batal')),
  note        text,
  deleted     boolean     not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
drop trigger if exists purchase_orders_set_updated on public.purchase_orders;
create trigger purchase_orders_set_updated before insert or update on public.purchase_orders
  for each row execute function public.set_updated_at();
alter table public.purchase_orders enable row level security;
drop policy if exists "purchase_orders_team" on public.purchase_orders;
create policy "purchase_orders_team" on public.purchase_orders for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.purchase_orders to authenticated;
revoke all on public.purchase_orders from anon;

do $$
begin
  alter publication supabase_realtime add table public.purchase_orders;
exception when duplicate_object then null;
end $$;

-- 2) Batas ROP hasil ubahan admin boleh DIBACA tim (mengubahnya tetap khusus admin)
drop policy if exists "settings_read"  on public.settings;
drop policy if exists "settings_admin" on public.settings;
create policy "settings_read" on public.settings for select to authenticated
  using (id in ('stock', 'rop') or public.dopa_is_admin());

notify pgrst, 'reload schema';

-- Cek hasilnya: harus muncul 1 baris bertuliskan SIAP
select case when to_regclass('public.purchase_orders') is not null
             and exists (select 1 from pg_policies where tablename = 'settings' and policyname = 'settings_read' and qual like '%rop%')
            then 'SIAP' else 'BELUM' end as status_purchasing;
