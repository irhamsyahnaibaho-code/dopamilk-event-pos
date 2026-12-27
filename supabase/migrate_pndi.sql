-- =====================================================================
-- MIGRASI: pesanan PNDI otomatis masuk Kasir
-- Menambah status bayar 'belum' (pesanan PNDI yang belum lunas).
-- Jalankan di project Supabase KASIR: SQL Editor > New query > paste ISI
-- file ini > Run. Aman diulang. Jalankan SEBELUM mengunggah kode baru.
-- Syarat: migrate_program.sql sudah dijalankan.
-- =====================================================================
alter table public.order_items drop constraint if exists order_items_payment_check;
alter table public.order_items add constraint order_items_payment_check
  check (payment in ('cash', 'qris', 'shopee', 'gofood', 'gratis', 'belum'));

notify pgrst, 'reload schema';

-- Cek hasilnya: harus muncul 1 baris bertuliskan SIAP
select case when pg_get_constraintdef(oid) like '%belum%' then 'SIAP' else 'BELUM' end as status_pndi
  from pg_constraint where conname = 'order_items_payment_check';
