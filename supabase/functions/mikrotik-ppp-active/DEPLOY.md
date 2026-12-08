# Deploy Edge Function "mikrotik-ppp-active"

## 1. Jalankan migration dulu

Supabase Dashboard → **SQL Editor** → New query → paste isi
`supabase/migrations/20261207010000_olt_snapshot.sql` → **Run**.

## 2. Deploy function-nya

1. Buka **Supabase Dashboard → Edge Functions**.
2. Klik **Create a new function**.
3. Nama function: `mikrotik-ppp-active` (harus persis ini).
4. Hapus isi default, paste seluruh isi file
   `supabase/functions/mikrotik-ppp-active/index.ts` dari repo ini.
5. Klik **Deploy**.

## 3. Secret

Function ini pakai secret Mikrotik yang **sama** dengan `mikrotik-set-isolir`
(`MIKROTIK_HOST`, `MIKROTIK_API_USER`, `MIKROTIK_API_PASSWORD`,
`MIKROTIK_CA_CERT`) — tidak perlu diset ulang. User API-nya cukup punya
izin baca `/ppp/active` (user isolir sudah punya).

## Cara tes cepat setelah setup

Login sebagai Pemilik di web app → menu **Data OLT** → **Upload Export OLT**
→ pilih file Excel export "All ONU List" dari dashboard Hioso. Kalau sukses,
muncul ringkasan "X ONU, Y PPP aktif, Z cocok ke Pelanggan" dan tabel
Kapasitas PON terisi.
