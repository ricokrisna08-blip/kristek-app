import type { OnuRow } from "../parseOltExport";
import { matchOnuToPelanggan } from "../matchOnuToPelanggan";

function onu(onuId: string, mac: string, status = "Up"): OnuRow {
  return {
    onuId,
    pon: onuId.split(":")[0],
    mac,
    status,
    rxPower: -20,
    txPower: null,
    distance: null,
    temperature: null,
    offlineReason: null,
  };
}

test("matches ONU = caller-id + 8, caller-id - 1, and exact MACs", () => {
  const result = matchOnuToPelanggan(
    [
      onu("0/4:28", "B4:E4:6B:74:8B:26"),
      onu("0/4:26", "68:D1:BA:AD:7B:38"),
      onu("0/4:62", "D8:A8:C8:5B:17:12"),
    ],
    [
      { name: "KRISTEK_anang", callerId: "B4:E4:6B:74:8B:1E" },
      { name: "KRISTEK_tiur2", callerId: "68:D1:BA:AD:7B:39" },
      { name: "KRISTEK_bakrie", callerId: "d8:a8:c8:5b:17:12" },
    ],
    [
      { id: "p-anang", mikrotikUsername: "KRISTEK_anang" },
      { id: "p-bakrie", mikrotikUsername: "KRISTEK_bakrie" },
    ],
    []
  );

  expect(result.rows.map((r) => [r.onuId, r.pppUsername, r.pelangganId, r.matchMethod])).toEqual([
    ["0/4:28", "KRISTEK_anang", "p-anang", "caller_id"],
    ["0/4:26", "KRISTEK_tiur2", null, "caller_id"],
    ["0/4:62", "KRISTEK_bakrie", "p-bakrie", "caller_id"],
  ]);
  expect(result.pppTanpaOnu).toEqual([]);
});

test("handles a caller-id + 8 that carries into the next byte", () => {
  const result = matchOnuToPelanggan(
    [onu("0/1:1", "B4:E4:6B:62:0A:04")],
    [{ name: "KRISTEK_neni", callerId: "B4:E4:6B:62:09:FC" }],
    [],
    []
  );

  expect(result.rows[0].pppUsername).toBe("KRISTEK_neni");
});

test("prefers the usual +8 offset over an unusual closer one", () => {
  const result = matchOnuToPelanggan(
    [onu("0/1:1", "00:00:00:00:00:10"), onu("0/1:2", "00:00:00:00:00:0A")],
    [{ name: "a", callerId: "00:00:00:00:00:08" }],
    [],
    []
  );

  expect(result.rows.map((r) => r.pppUsername)).toEqual(["a", null]);
});

test("ignores Down ONUs and reports PPP sessions without an ONU", () => {
  const result = matchOnuToPelanggan(
    [onu("0/3:5", "B4:E4:6B:74:8B:26", "Down")],
    [
      { name: "KRISTEK_anang", callerId: "B4:E4:6B:74:8B:1E" },
      { name: "KRISTEK_alan", callerId: "C0:25:2F:7D:55:0D" },
    ],
    [],
    []
  );

  expect(result.rows[0].matchMethod).toBeNull();
  expect(result.pppTanpaOnu.map((p) => p.name)).toEqual(["KRISTEK_anang", "KRISTEK_alan"]);
});

test("falls back to the previous upload for ONUs whose PPP is not logged in", () => {
  const result = matchOnuToPelanggan(
    [onu("0/1:29", "68:D1:BA:65:56:00"), onu("0/1:30", "68:D1:BA:65:56:10", "Down")],
    [],
    [],
    [
      { mac: "68:D1:BA:65:56:00", pelangganId: "p-iwan", pppUsername: "KRISTEK_iwanac" },
      { mac: "68:D1:BA:65:56:10", pelangganId: "p-lama", pppUsername: "KRISTEK_lama" },
    ]
  );

  expect(result.rows.map((r) => [r.pelangganId, r.matchMethod])).toEqual([
    ["p-iwan", "riwayat"],
    ["p-lama", "riwayat"],
  ]);
});

test("does not carry over a Pelanggan that moved to a new ONU", () => {
  const result = matchOnuToPelanggan(
    [onu("0/4:62", "D8:A8:C8:5B:17:12"), onu("0/3:17", "F8:6C:E1:7F:7E:13", "Down")],
    [{ name: "KRISTEK_bakrie", callerId: "D8:A8:C8:5B:17:12" }],
    [{ id: "p-bakrie", mikrotikUsername: "KRISTEK_bakrie" }],
    [{ mac: "F8:6C:E1:7F:7E:13", pelangganId: "p-bakrie", pppUsername: "KRISTEK_bakrie" }]
  );

  expect(result.rows.map((r) => r.pelangganId)).toEqual(["p-bakrie", null]);
});
