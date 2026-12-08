import type { SupabaseClient } from "@supabase/supabase-js";
import type { SnapshotRow } from "./summarizeOlt";

export type LatestOltSnapshot = {
  uploadedAt: string;
  fileName: string;
  pppAktif: number;
  rows: SnapshotRow[];
};

export async function getLatestOltSnapshot(
  client: SupabaseClient
): Promise<LatestOltSnapshot | null> {
  const { data: upload, error: uploadError } = await client
    .from("olt_upload")
    .select("id, file_name, uploaded_at, ppp_aktif")
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (uploadError || !upload) {
    return null;
  }

  const { data, error } = await client
    .from("onu_snapshot")
    .select(
      "onu_id, pon, mac, status, rx_power, ppp_username, pelanggan_id, pelanggan:pelanggan_id (nama, odp:odp_id (label), paket:paket_id (nama))"
    )
    .eq("upload_id", upload.id)
    .order("pon")
    .order("onu_id");

  if (error || !data) {
    return null;
  }

  return {
    uploadedAt: upload.uploaded_at,
    fileName: upload.file_name,
    pppAktif: upload.ppp_aktif,
    rows: data.map((row: any) => ({
      onuId: row.onu_id,
      pon: row.pon,
      mac: row.mac,
      status: row.status,
      rxPower: row.rx_power === null ? null : Number(row.rx_power),
      pppUsername: row.ppp_username ?? null,
      pelangganId: row.pelanggan_id ?? null,
      pelangganNama: row.pelanggan?.nama ?? null,
      odpLabel: row.pelanggan?.odp?.label ?? null,
      paketNama: row.pelanggan?.paket?.nama ?? null,
    })),
  };
}
