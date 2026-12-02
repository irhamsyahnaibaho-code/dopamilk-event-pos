-- =====================================================================
-- MIGRASI: menambah fitur potongan / voucher per cup
-- Jalankan SEKALI di Supabase > SQL Editor > New query > Run.
-- Pesanan lama otomatis tanpa potongan. Aman dijalankan berulang.
-- (Kalau kolom payment belum ada, baris pertama juga menambahkannya.)
-- =====================================================================
alter table public.order_items
  add column if not exists payment text not null default 'cash' check (payment in ('cash', 'qris'));

alter table public.order_items
  add column if not exists discount_pct    integer not null default 0 check (discount_pct between 0 and 100),
  add column if not exists discount_amount integer not null default 0 check (discount_amount >= 0),
  add column if not exists discount_label  text;
