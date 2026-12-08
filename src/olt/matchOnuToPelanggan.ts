import type { OnuRow } from "./parseOltExport";

export type PppActive = {
  name: string;
  callerId: string;
};

export type PelangganRef = {
  id: string;
  mikrotikUsername: string | null;
};

// Pasangan MAC ONU -> Pelanggan dari upload sebelumnya, dipakai kalau
// PPP-nya lagi tidak login (misal kena isolir) supaya ONU-nya tetap
// ketahuan milik siapa.
export type PreviousOnuMatch = {
  mac: string;
  pelangganId: string | null;
  pppUsername: string | null;
};

export type MatchMethod = "caller_id" | "riwayat";

export type MatchedOnuRow = OnuRow & {
  pppUsername: string | null;
  callerId: string | null;
  pelangganId: string | null;
  matchMethod: MatchMethod | null;
};

export type MatchOnuResult = {
  rows: MatchedOnuRow[];
  // Sesi PPP aktif yang tidak ketemu ONU-nya -- biasanya Pelanggan yang
  // pasang router sendiri di belakang ONU bridge, jadi caller-id-nya MAC
  // router, bukan MAC ONU.
  pppTanpaOnu: PppActive[];
};

// MAC yang dikirim ONU ke PPPoE (caller-id) biasanya beda tipis dari MAC
// ONU yang tercatat di OLT: kebanyakan vendor ONU = caller-id + 8, sebagian
// (68:D1:BA, 68:8B:0F, C0:D0:FF) ONU = caller-id - 1, sisanya sama persis.
// Selisih lain sampai +-8 tetap diterima tapi kalah prioritas.
const MAX_MAC_SELISIH = 8;
const SELISIH_UMUM = [0, 8, -1];

export function matchOnuToPelanggan(
  onus: OnuRow[],
  pppActive: PppActive[],
  pelanggan: PelangganRef[],
  previous: PreviousOnuMatch[]
): MatchOnuResult {
  const candidates: Array<{ rank: number; onuIndex: number; pppIndex: number }> = [];
  onus.forEach((onu, onuIndex) => {
    if (onu.status !== "Up") return;
    const onuValue = macToNumber(onu.mac);
    pppActive.forEach((ppp, pppIndex) => {
      const callerValue = macToNumber(ppp.callerId);
      if (onuValue === null || callerValue === null) return;
      const selisih = onuValue - callerValue;
      if (Math.abs(selisih) > MAX_MAC_SELISIH) return;
      const rank = SELISIH_UMUM.includes(selisih) ? Math.abs(selisih) : 10 + Math.abs(selisih);
      candidates.push({ rank, onuIndex, pppIndex });
    });
  });
  candidates.sort((a, b) => a.rank - b.rank);

  const pppByOnu = new Map<number, number>();
  const usedPpp = new Set<number>();
  for (const candidate of candidates) {
    if (pppByOnu.has(candidate.onuIndex) || usedPpp.has(candidate.pppIndex)) continue;
    pppByOnu.set(candidate.onuIndex, candidate.pppIndex);
    usedPpp.add(candidate.pppIndex);
  }

  const pelangganByUsername = new Map<string, string>();
  for (const p of pelanggan) {
    if (p.mikrotikUsername) pelangganByUsername.set(p.mikrotikUsername.trim(), p.id);
  }
  const previousByMac = new Map(previous.map((p) => [p.mac.toUpperCase(), p]));

  const rows: MatchedOnuRow[] = onus.map((onu, onuIndex) => {
    const pppIndex = pppByOnu.get(onuIndex);
    if (pppIndex !== undefined) {
      const ppp = pppActive[pppIndex];
      return {
        ...onu,
        pppUsername: ppp.name,
        callerId: ppp.callerId.toUpperCase(),
        pelangganId: pelangganByUsername.get(ppp.name) ?? null,
        matchMethod: "caller_id",
      };
    }
    return { ...onu, pppUsername: null, callerId: null, pelangganId: null, matchMethod: null };
  });

  // Riwayat cuma dipakai buat ONU yang belum dapat pasangan, dan tidak boleh
  // merebut Pelanggan/PPP yang barusan sudah ketemu ONU lain lewat caller-id
  // (berarti Pelanggan itu sudah pindah ke ONU baru).
  const takenPelanggan = new Set(rows.map((r) => r.pelangganId).filter(Boolean));
  const takenPpp = new Set(rows.map((r) => r.pppUsername).filter(Boolean));
  for (const row of rows) {
    if (row.matchMethod) continue;
    const prev = previousByMac.get(row.mac);
    if (!prev || (!prev.pelangganId && !prev.pppUsername)) continue;
    if (prev.pelangganId && takenPelanggan.has(prev.pelangganId)) continue;
    if (prev.pppUsername && takenPpp.has(prev.pppUsername)) continue;
    row.pelangganId = prev.pelangganId;
    row.pppUsername = prev.pppUsername;
    row.matchMethod = "riwayat";
    if (prev.pelangganId) takenPelanggan.add(prev.pelangganId);
    if (prev.pppUsername) takenPpp.add(prev.pppUsername);
  }

  return {
    rows,
    pppTanpaOnu: pppActive.filter((_, index) => !usedPpp.has(index)),
  };
}

function macToNumber(mac: string): number | null {
  const hex = mac.replace(/[:-]/g, "");
  if (!/^[0-9a-fA-F]{12}$/.test(hex)) return null;
  return parseInt(hex, 16);
}
