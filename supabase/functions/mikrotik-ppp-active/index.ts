// Edge Function: mikrotik-ppp-active
//
// Ambil daftar sesi PPPoE yang sedang aktif (nama secret + caller-id) dari
// Mikrotik RouterOS v7 REST API (GET .../rest/ppp/active). Dipakai layar
// Data OLT waktu Pemilik upload export ONU dari OLT: caller-id tiap sesi
// dicocokkan dengan MAC ONU supaya ketahuan ONU mana milik Pelanggan siapa.
// Pencocokannya sendiri dilakukan di app (src/olt/matchOnuToPelanggan.ts),
// function ini cuma baca data dari router.
//
// HARUS jadi Edge Function (bukan kode di app) karena butuh kredensial API
// Mikrotik yang tidak boleh ada di bundle mobile. Pakai secret yang sama
// dengan mikrotik-set-isolir. Lihat DEPLOY.md di folder ini.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Lihat catatan yang sama di mikrotik-set-isolir/index.ts.
const MIKROTIK_TIMEOUT_MS = 10_000;

function createMikrotikHttpClient(): Deno.HttpClient | undefined {
  const caCert = Deno.env.get("MIKROTIK_CA_CERT");
  if (!caCert) return undefined;
  return Deno.createHttpClient({ caCerts: [caCert] });
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function fetchPppActive(): Promise<
  | { success: true; sessions: Array<{ name: string; callerId: string }> }
  | { success: false; error: string }
> {
  const host = Deno.env.get("MIKROTIK_HOST");
  const user = Deno.env.get("MIKROTIK_API_USER");
  const password = Deno.env.get("MIKROTIK_API_PASSWORD");

  if (!host || !user || !password) {
    return {
      success: false,
      error: "Kredensial Mikrotik belum diset (lihat DEPLOY.md mikrotik-set-isolir).",
    };
  }

  try {
    const res = await fetch(`https://${host}/rest/ppp/active?.proplist=name,caller-id`, {
      headers: { Authorization: "Basic " + btoa(`${user}:${password}`) },
      signal: AbortSignal.timeout(MIKROTIK_TIMEOUT_MS),
      client: createMikrotikHttpClient(),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return {
        success: false,
        error: `Gagal membaca PPP aktif dari Mikrotik (${res.status})${detail ? `: ${detail}` : ""}.`,
      };
    }

    const rows = (await res.json()) as Array<{ name?: string; "caller-id"?: string }>;
    return {
      success: true,
      sessions: rows
        .filter((row) => row.name && row["caller-id"])
        .map((row) => ({ name: row.name!, callerId: row["caller-id"]! })),
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      success: false,
      error: isTimeout
        ? `Router Mikrotik tidak merespons dalam ${MIKROTIK_TIMEOUT_MS / 1000} detik.`
        : `Gagal konek ke Mikrotik: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return jsonResponse({ error: "Missing Authorization header" }, 401);
  }

  const callerClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: "Sesi tidak valid" }, 401);
  }

  const { data: profile, error: profileError } = await callerClient
    .from("users")
    .select("role")
    .eq("id", userData.user.id)
    .single();

  if (profileError || !profile || profile.role !== "pemilik") {
    return jsonResponse({ error: "Hanya Pemilik yang boleh upload data OLT" }, 403);
  }

  const result = await fetchPppActive();
  if (!result.success) {
    return jsonResponse({ error: result.error }, 502);
  }

  return jsonResponse({ sessions: result.sessions }, 200);
});
