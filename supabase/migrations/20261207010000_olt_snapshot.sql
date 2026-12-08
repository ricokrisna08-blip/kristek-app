-- Data OLT: snapshot daftar ONU dari export Excel dashboard Hioso, plus
-- pasangan ONU -> Pelanggan hasil pencocokan MAC dengan sesi PPPoE aktif.
-- Setiap upload jadi satu snapshot utuh (bukan update baris), supaya PON
-- per ODP selalu dihitung dari kondisi lapangan terbaru dan riwayat
-- perpindahan jalur tetap tersimpan.
--
-- Jalankan di Supabase Dashboard -> SQL Editor -> New query -> Run.

create table if not exists public.olt_upload (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  uploaded_by uuid not null references public.users (id),
  uploaded_at timestamptz not null default now(),
  total_onu integer not null,
  onu_up integer not null,
  ppp_aktif integer not null
);

create table if not exists public.onu_snapshot (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.olt_upload (id) on delete cascade,
  onu_id text not null,
  pon text not null,
  mac text not null,
  status text not null,
  rx_power numeric,
  tx_power numeric,
  distance integer,
  temperature numeric,
  offline_reason text,
  ppp_username text,
  caller_id text,
  pelanggan_id uuid references public.pelanggan (id) on delete set null,
  match_method text check (match_method in ('caller_id', 'riwayat'))
);

create index if not exists onu_snapshot_upload_idx on public.onu_snapshot (upload_id);
create index if not exists onu_snapshot_pelanggan_idx on public.onu_snapshot (pelanggan_id);
create index if not exists olt_upload_uploaded_at_idx on public.olt_upload (uploaded_at desc);

alter table public.olt_upload enable row level security;
alter table public.onu_snapshot enable row level security;

-- OLT itu infrastruktur bersama lintas Wilayah (satu OLT melayani semua
-- ODP), jadi Pemilik dan Admin sama-sama baca semua snapshot. Nama/ODP
-- Pelanggan yang di-join tetap ikut RLS pelanggan masing-masing.
create policy "pemilik and admin can read olt_upload"
  on public.olt_upload for select
  to authenticated
  using (public.current_user_role() in ('pemilik', 'admin'));

create policy "pemilik and admin can read onu_snapshot"
  on public.onu_snapshot for select
  to authenticated
  using (public.current_user_role() in ('pemilik', 'admin'));

-- Tidak ada insert policy: snapshot cuma boleh masuk lewat RPC di bawah,
-- supaya header upload dan semua baris ONU tersimpan atomik (tidak ada
-- upload setengah jadi kalau koneksi putus di tengah).
create or replace function public.import_olt_snapshot(
  p_file_name text,
  p_ppp_aktif integer,
  p_rows jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_upload_id uuid;
begin
  if public.current_user_role() <> 'pemilik' then
    raise exception 'Hanya Pemilik yang boleh upload data OLT';
  end if;

  insert into public.olt_upload (file_name, uploaded_by, total_onu, onu_up, ppp_aktif)
  values (
    p_file_name,
    auth.uid(),
    jsonb_array_length(p_rows),
    (select count(*) from jsonb_array_elements(p_rows) r where r->>'status' = 'Up'),
    p_ppp_aktif
  )
  returning id into v_upload_id;

  insert into public.onu_snapshot (
    upload_id, onu_id, pon, mac, status, rx_power, tx_power, distance,
    temperature, offline_reason, ppp_username, caller_id, pelanggan_id, match_method
  )
  select
    v_upload_id, r.onu_id, r.pon, r.mac, r.status, r.rx_power, r.tx_power, r.distance,
    r.temperature, r.offline_reason, r.ppp_username, r.caller_id,
    -- Pelanggan bisa saja sudah dihapus di antara upload sebelumnya dan
    -- sekarang (pasangan "riwayat"); jangan sampai satu id basi bikin
    -- seluruh upload gagal karena foreign key.
    (select p.id from public.pelanggan p where p.id = r.pelanggan_id),
    r.match_method
  from jsonb_to_recordset(p_rows) as r(
    onu_id text, pon text, mac text, status text, rx_power numeric, tx_power numeric,
    distance integer, temperature numeric, offline_reason text, ppp_username text,
    caller_id text, pelanggan_id uuid, match_method text
  );

  return v_upload_id;
end;
$$;

revoke all on function public.import_olt_snapshot(text, integer, jsonb) from public;
grant execute on function public.import_olt_snapshot(text, integer, jsonb) to authenticated;
