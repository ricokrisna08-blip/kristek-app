import { paketMbps, summarizeOlt, type SnapshotRow } from "../summarizeOlt";

function row(overrides: Partial<SnapshotRow>): SnapshotRow {
  return {
    onuId: "0/1:1",
    pon: "0/1",
    mac: "00:00:00:00:00:01",
    status: "Up",
    rxPower: -20,
    pppUsername: null,
    pelangganId: null,
    pelangganNama: null,
    odpLabel: null,
    paketNama: null,
    ...overrides,
  };
}

test("counts registered/Up/Down, weak RX and bandwidth per PON", () => {
  const summary = summarizeOlt([
    row({ pon: "0/4", rxPower: -18, pelangganId: "a", paketNama: "15Mbps - B" }),
    row({ pon: "0/4", rxPower: -28, pelangganId: "b", paketNama: "10Mbps - 15Mbps - D" }),
    row({ pon: "0/4", status: "Down", rxPower: null, paketNama: "30Mbps - B" }),
    row({ pon: "0/10", rxPower: -20, paketNama: "PAKET GRATIS" }),
  ]);

  expect(summary.perPon).toEqual([
    { pon: "0/4", terdaftar: 3, up: 2, down: 1, rxRataRata: -23, rxLemah: 1, bandwidthMbps: 30 },
    { pon: "0/10", terdaftar: 1, up: 1, down: 0, rxRataRata: -20, rxLemah: 0, bandwidthMbps: 0 },
  ]);
});

test("derives each ODP's PON from Up ONUs and flags ODPs split across PONs", () => {
  const summary = summarizeOlt([
    row({ pon: "0/1", odpLabel: "ODP-IWANAC" }),
    row({ pon: "0/1", odpLabel: "ODP-IWANAC" }),
    row({ pon: "0/4", odpLabel: "ODP-IWANAC" }),
    row({ pon: "0/2", odpLabel: "ODP-KAIDA" }),
    // ONU Down di port lama (registrasi basi) tidak ikut menentukan PON.
    row({ pon: "0/3", odpLabel: "ODP-KAIDA", status: "Down" }),
  ]);

  expect(summary.perOdp).toEqual([
    { odpLabel: "ODP-IWANAC", jumlahPerPon: { "0/1": 2, "0/4": 1 }, ponUtama: "0/1", campur: true },
    { odpLabel: "ODP-KAIDA", jumlahPerPon: { "0/2": 1 }, ponUtama: "0/2", campur: false },
  ]);
});

test("lists weak RX, ONUs without an owner, and PPP users missing from the app", () => {
  const summary = summarizeOlt([
    row({ onuId: "0/2:60", rxPower: -29.6, pelangganId: "hera" }),
    row({ onuId: "0/3:28", rxPower: -30.5, pelangganId: "agus" }),
    row({ onuId: "0/4:3" }),
    row({ onuId: "0/1:9", pppUsername: "KRISRTEK_andi" }),
  ]);

  expect(summary.rxLemah.map((r) => r.onuId)).toEqual(["0/3:28", "0/2:60"]);
  expect(summary.onuUpTanpaPelanggan.map((r) => r.onuId)).toEqual(["0/4:3"]);
  expect(summary.pppTanpaPelangganApp.map((r) => r.onuId)).toEqual(["0/1:9"]);
});

test("paketMbps reads the highest Mbps figure in a Paket name", () => {
  expect(paketMbps("15Mbps - B")).toBe(15);
  expect(paketMbps("Dinet 200k - 30Mbps")).toBe(30);
  expect(paketMbps("10Mbps - 15Mbps - D")).toBe(15);
  expect(paketMbps("PAKET GRATIS")).toBe(0);
  expect(paketMbps(null)).toBe(0);
});
