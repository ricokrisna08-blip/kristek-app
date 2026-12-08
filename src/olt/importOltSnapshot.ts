import type { SupabaseClient } from "@supabase/supabase-js";
import { parseOltExport } from "./parseOltExport";
import {
  matchOnuToPelanggan,
  type PppActive,
  type PreviousOnuMatch,
} from "./matchOnuToPelanggan";

export type ImportOltSnapshotResult =
  | {
      success: true;
      totalOnu: number;
      onuUp: number;
      pppAktif: number;
      cocokPelanggan: number;
    }
  | { success: false; error: string };

// Lihat catatan yang sama di setPelangganIsolir.ts.
const INVOKE_TIMEOUT_MS = 15_000;

// Alur upload: baca file export OLT -> ambil PPP aktif dari Mikrotik ->
// cocokkan MAC ONU ke Pelanggan (pakai pasangan upload sebelumnya sebagai
// cadangan) -> simpan sebagai satu snapshot baru lewat RPC.
export async function importOltSnapshot(
  client: SupabaseClient,
  fileName: string,
  data: ArrayBuffer | Uint8Array
): Promise<ImportOltSnapshotResult> {
  const parsed = parseOltExport(data);
  if (!parsed.success) return parsed;

  const ppp = await fetchPppActive(client);
  if (!ppp.success) return ppp;

  const { data: pelanggan, error: pelangganError } = await client
    .from("pelanggan")
    .select("id, mikrotik_username");
  if (pelangganError || !pelanggan) {
    return { success: false, error: "Gagal memuat data Pelanggan. Coba lagi." };
  }

  const previous = await loadPreviousMatches(client);

  const { rows } = matchOnuToPelanggan(
    parsed.rows,
    ppp.sessions,
    pelanggan.map((p: any) => ({ id: p.id, mikrotikUsername: p.mikrotik_username ?? null })),
    previous
  );

  const { error: rpcError } = await client.rpc("import_olt_snapshot", {
    p_file_name: fileName,
    p_ppp_aktif: ppp.sessions.length,
    p_rows: rows.map((r) => ({
      onu_id: r.onuId,
      pon: r.pon,
      mac: r.mac,
      status: r.status,
      rx_power: r.rxPower,
      tx_power: r.txPower,
      distance: r.distance,
      temperature: r.temperature,
      offline_reason: r.offlineReason,
      ppp_username: r.pppUsername,
      caller_id: r.callerId,
      pelanggan_id: r.pelangganId,
      match_method: r.matchMethod,
    })),
  });
  if (rpcError) {
    return { success: false, error: `Gagal menyimpan data OLT: ${rpcError.message}` };
  }

  return {
    success: true,
    totalOnu: rows.length,
    onuUp: rows.filter((r) => r.status === "Up").length,
    pppAktif: ppp.sessions.length,
    cocokPelanggan: rows.filter((r) => r.pelangganId).length,
  };
}

async function loadPreviousMatches(client: SupabaseClient): Promise<PreviousOnuMatch[]> {
  const { data: latest } = await client
    .from("olt_upload")
    .select("id")
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!latest) return [];

  const { data } = await client
    .from("onu_snapshot")
    .select("mac, pelanggan_id, ppp_username")
    .eq("upload_id", latest.id)
    .not("match_method", "is", null);

  return (data ?? []).map((row: any) => ({
    mac: row.mac,
    pelangganId: row.pelanggan_id ?? null,
    pppUsername: row.ppp_username ?? null,
  }));
}

async function fetchPppActive(
  client: SupabaseClient
): Promise<{ success: true; sessions: PppActive[] } | { success: false; error: string }> {
  const { data, error } = await withTimeout(
    client.functions.invoke("mikrotik-ppp-active", { body: {} }),
    INVOKE_TIMEOUT_MS
  ).catch((err: Error) => ({
    data: null,
    error: err.name === "TimeoutError" ? { timedOut: true } : err,
  }));

  if ((error as { timedOut?: boolean } | null)?.timedOut) {
    return {
      success: false,
      error: "Tidak ada respons dari server. Cek koneksi internet dan coba lagi.",
    };
  }

  if (error) {
    const detail = await readFunctionErrorMessage(error);
    return { success: false, error: detail ?? "Gagal mengambil PPP aktif dari Mikrotik." };
  }

  if (!Array.isArray(data?.sessions)) {
    return { success: false, error: "Respons Mikrotik tidak valid." };
  }

  return { success: true, sessions: data.sessions };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`Timed out after ${ms}ms`);
      err.name = "TimeoutError";
      reject(err);
    }, ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Lihat catatan yang sama di setPelangganIsolir.ts.
async function readFunctionErrorMessage(error: unknown): Promise<string | null> {
  const context = (error as { context?: Response } | null)?.context;
  if (!context || typeof context.json !== "function") return null;

  try {
    const body = await context.json();
    return typeof body?.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}
