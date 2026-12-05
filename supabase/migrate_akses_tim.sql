-- =====================================================================
-- MIGRASI: akses tim untuk Stok & Belanja
-- Semua akun yang login boleh lihat & catat belanja dan hitung stok.
-- Keuangan (HPP, laba, investor) dan pengaturan keuangan tetap khusus admin/owner.
-- Jalankan SEKALI di Supabase > SQL Editor > New query > Run. Aman diulang.
-- =====================================================================

-- Belanja & hitung stok: semua akun login
drop policy if exists "purchases_admin" on public.purchases;
drop policy if exists "purchases_team" on public.purchases;
create policy "purchases_team" on public.purchases for all to authenticated using (true) with check (true);

drop policy if exists "stock_adjustments_admin" on public.stock_adjustments;
drop policy if exists "stock_adjustments_team" on public.stock_adjustments;
create policy "stock_adjustments_team" on public.stock_adjustments for all to authenticated using (true) with check (true);

-- Pengaturan: tim hanya boleh MEMBACA pengaturan stok (lead time, cadangan hari).
-- Pengaturan keuangan (id 'finance') dan semua perubahan hanya admin.
drop policy if exists "settings_admin" on public.settings;
drop policy if exists "settings_read" on public.settings;
drop policy if exists "settings_write" on public.settings;
create policy "settings_read" on public.settings for select to authenticated using (id = 'stock' or public.dopa_is_admin());
create policy "settings_write" on public.settings for all to authenticated using (public.dopa_is_admin()) with check (public.dopa_is_admin());

-- Direksi sebagai admin (keuangan & pengaturan). Tambah email lain di dalam kurung kalau perlu.
insert into public.admins (user_id, email)
select id, email from auth.users where lower(email) in (
  lower('irhamsyahnaibaho@gmail.com'),
  lower('hanifrais0004@gmail.com'),
  lower('wiraghani.26@gmail.com')
)
on conflict (user_id) do nothing;

-- Cek: harus muncul email owner
select email from public.admins;
