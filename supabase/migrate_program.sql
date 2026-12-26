-- =====================================================================
-- MIGRASI: jatah Fitri, Dopa Fams 6rb, reward musyrif, marketing,
--          dan pembayaran ShopeeFood / GoFood
-- Jalankan di project Supabase KASIR (bukan project Dashboard Tim Dopa):
-- SQL Editor > New query > paste ISI file ini > Run. Aman diulang.
-- Jalankan SEBELUM mengunggah kode baru. Data lama tidak berubah.
-- =====================================================================

-- 1) Pembayaran baru. 'gratis' = cup jatah/marketing (tidak ada uang masuk)
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.order_items'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%payment%' loop
    execute format('alter table public.order_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.order_items add constraint order_items_payment_check
  check (payment in ('cash', 'qris', 'shopee', 'gofood', 'gratis'));

-- 2) Jenis pencatatan: penjualan biasa atau program
alter table public.order_items
  add column if not exists tipe     text not null default 'jual',
  add column if not exists penerima text,
  add column if not exists catatan  text,
  add column if not exists ref      text;   -- penghubung ke reward/voucher di Dashboard PNDI
alter table public.order_items drop constraint if exists order_items_tipe_check;
alter table public.order_items add constraint order_items_tipe_check
  check (tipe in ('jual', 'fitri', 'fams', 'musyrif', 'marketing'));

-- 3) Beban marketing berupa uang (iklan, endorse, cetak, dll)
create table if not exists public.expenses (
  id          uuid primary key,
  exp_date    date        not null,
  kind        text        not null default 'marketing',
  name        text        not null,
  amount      numeric     not null check (amount > 0),
  note        text,
  deleted     boolean     not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
drop trigger if exists expenses_set_updated on public.expenses;
create trigger expenses_set_updated before insert or update on public.expenses
  for each row execute function public.set_updated_at();
alter table public.expenses enable row level security;
drop policy if exists "expenses_team" on public.expenses;
create policy "expenses_team" on public.expenses for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.expenses to authenticated;
revoke all on public.expenses from anon;

do $$
begin
  alter publication supabase_realtime add table public.expenses;
exception when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';

-- Cek hasilnya: harus muncul 1 baris, kolom_baru = 4 dan tabel_beban = 1
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'order_items'
     and column_name in ('tipe', 'penerima', 'catatan', 'ref')) as kolom_baru,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'expenses') as tabel_beban;
