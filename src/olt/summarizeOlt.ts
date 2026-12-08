// Ringkasan satu snapshot OLT: kapasitas per PON, PON asal tiap ODP, dan
// daftar yang perlu dicek. Murni hitungan dari baris snapshot, jadi kalau
// jalur sebuah ODP dipindah ke PON lain, ringkasan ini ikut berubah sendiri
// begitu export OLT terbaru di-upload -- tidak ada PON yang diinput manual.

export type SnapshotRow = {
  onuId: string;
  pon: string;
  mac: string;
  status: string;
  rxPower: number | null;
  pppUsername: string | null;
  pelangganId: string | null;
  pelangganNama: string | null;
  odpLabel: string | null;
  paketNama: string | null;
};

export type PonSummary = {
  pon: string;
  terdaftar: number;
  up: number;
  down: number;
  rxRataRata: number | null;
  rxLemah: number;
  bandwidthMbps: number;
};

export type OdpSummary = {
  odpLabel: string;
  jumlahPerPon: Record<string, number>;
  ponUtama: string;
  campur: boolean;
};

export type OltSummary = {
  perPon: PonSummary[];
  perOdp: OdpSummary[];
  rxLemah: SnapshotRow[];
  onuUpTanpaPelanggan: SnapshotRow[];
  pppTanpaPelangganApp: SnapshotRow[];
};

// RX di bawah ini dianggap lemah -- di atas -27 dBm biasanya masih stabil
// untuk ONU EPON, di bawahnya mulai sering putus-sambung.
export const RX_LEMAH_DBM = -27;

export function summarizeOlt(rows: SnapshotRow[]): OltSummary {
  const ponMap = new Map<string, SnapshotRow[]>();
  for (const row of rows) {
    ponMap.set(row.pon, [...(ponMap.get(row.pon) ?? []), row]);
  }

  const perPon: PonSummary[] = [...ponMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([pon, ponRows]) => {
      const upRows = ponRows.filter((r) => r.status === "Up");
      const rxValues = upRows.map((r) => r.rxPower).filter((v): v is number => v !== null);
      return {
        pon,
        terdaftar: ponRows.length,
        up: upRows.length,
        down: ponRows.length - upRows.length,
        rxRataRata: rxValues.length
          ? Math.round((rxValues.reduce((sum, v) => sum + v, 0) / rxValues.length) * 10) / 10
          : null,
        rxLemah: rxValues.filter((v) => v < RX_LEMAH_DBM).length,
        bandwidthMbps: upRows.reduce((sum, r) => sum + paketMbps(r.paketNama), 0),
      };
    });

  // PON sebuah ODP dihitung dari ONU Pelanggan-nya yang sedang Up saja --
  // ONU Down bisa jadi registrasi basi di port lama setelah jalur dipindah.
  const odpMap = new Map<string, Record<string, number>>();
  for (const row of rows) {
    if (!row.odpLabel || row.status !== "Up") continue;
    const counts = odpMap.get(row.odpLabel) ?? {};
    counts[row.pon] = (counts[row.pon] ?? 0) + 1;
    odpMap.set(row.odpLabel, counts);
  }
  const perOdp: OdpSummary[] = [...odpMap.entries()]
    .map(([odpLabel, jumlahPerPon]) => {
      const ponUtama = Object.entries(jumlahPerPon).sort((a, b) => b[1] - a[1])[0][0];
      return { odpLabel, jumlahPerPon, ponUtama, campur: Object.keys(jumlahPerPon).length > 1 };
    })
    .sort((a, b) => Number(b.campur) - Number(a.campur) || a.odpLabel.localeCompare(b.odpLabel));

  const upRows = rows.filter((r) => r.status === "Up");
  return {
    perPon,
    perOdp,
    rxLemah: upRows
      .filter((r) => r.rxPower !== null && r.rxPower < RX_LEMAH_DBM)
      .sort((a, b) => (a.rxPower ?? 0) - (b.rxPower ?? 0)),
    onuUpTanpaPelanggan: upRows.filter((r) => !r.pelangganId && !r.pppUsername),
    pppTanpaPelangganApp: rows.filter((r) => r.pppUsername && !r.pelangganId),
  };
}

// Nama Paket memuat kecepatannya ("15Mbps - B", "10Mbps - 15Mbps - D",
// "Dinet 200k - 30Mbps"); kalau ada dua angka, yang dipakai yang terbesar.
// Paket tanpa angka Mbps (misal "PAKET GRATIS") dihitung 0.
export function paketMbps(paketNama: string | null): number {
  if (!paketNama) return 0;
  const speeds = [...paketNama.matchAll(/(\d+)\s*Mbps/gi)].map((m) => Number(m[1]));
  return speeds.length ? Math.max(...speeds) : 0;
}
