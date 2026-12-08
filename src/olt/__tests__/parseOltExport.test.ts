import * as XLSX from "xlsx";
import { parseOltExport } from "../parseOltExport";

function buildFile(rows: unknown[][]): Uint8Array {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as Uint8Array;
}

const HEADER = ["Id", "Name", "MacAddress", "Status", "Distance", "Temperature", "TxPower", "RxPower", "OfflineReason"];

test("finds the header below Hioso title rows and parses ONU rows", () => {
  const file = buildFile([
    [null],
    ["All ONU List  All:2 OnLine:1"],
    HEADER,
    [" 0/4:28", "NA", "b4:e4:6b:74:8b:26", "Up", 306, 48, 2.25, -17.7, null],
    [" 0/2:1", "NA", "B4:E4:6B:6D:07:50", "Down", 463, null, null, "-", "Dying_gasp"],
  ]);

  const result = parseOltExport(file);

  expect(result).toEqual({
    success: true,
    rows: [
      {
        onuId: "0/4:28",
        pon: "0/4",
        mac: "B4:E4:6B:74:8B:26",
        status: "Up",
        rxPower: -17.7,
        txPower: 2.25,
        distance: 306,
        temperature: 48,
        offlineReason: null,
      },
      {
        onuId: "0/2:1",
        pon: "0/2",
        mac: "B4:E4:6B:6D:07:50",
        status: "Down",
        rxPower: null,
        txPower: null,
        distance: 463,
        temperature: null,
        offlineReason: "Dying_gasp",
      },
    ],
  });
});

test("skips rows without a valid MAC", () => {
  const file = buildFile([HEADER, ["0/1:1", "NA", "", "Up"], ["0/1:2", "NA", "00:11:41:25:A4:55", "Up"]]);

  const result = parseOltExport(file);

  expect(result.success && result.rows.map((r) => r.onuId)).toEqual(["0/1:2"]);
});

test("rejects a file that is not an OLT ONU export", () => {
  const file = buildFile([["Nama", "Alamat"], ["Budi", "Jl. Mawar"]]);

  expect(parseOltExport(file)).toEqual({
    success: false,
    error: "Kolom MacAddress tidak ditemukan. Pastikan ini file export ONU List dari OLT.",
  });
});
