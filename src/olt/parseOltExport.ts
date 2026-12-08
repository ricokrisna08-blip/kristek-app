import * as XLSX from "xlsx";

export type OnuStatus = "Up" | "Down" | string;

export type OnuRow = {
  onuId: string; // "0/4:28"
  pon: string; // "0/4"
  mac: string; // "B4:E4:6B:74:8B:26"
  status: OnuStatus;
  rxPower: number | null;
  txPower: number | null;
  distance: number | null;
  temperature: number | null;
  offlineReason: string | null;
};

export type ParseOltExportResult =
  | { success: true; rows: OnuRow[] }
  | { success: false; error: string };

// Export "All ONU List" dari dashboard Hioso punya beberapa baris judul di
// atas header (misal "All ONU List  All:177  OnLine:140 ..."), jadi baris
// header dicari lewat kolom MacAddress, bukan diasumsikan di baris pertama.
const REQUIRED_COLUMNS = ["Id", "MacAddress", "Status"];

const MAC_PATTERN = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

export function parseOltExport(data: ArrayBuffer | Uint8Array): ParseOltExportResult {
  let sheetRows: unknown[][];
  try {
    const workbook = XLSX.read(data, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    sheetRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  } catch {
    return { success: false, error: "File tidak bisa dibaca. Pastikan file Excel export dari OLT." };
  }

  const headerIndex = sheetRows.findIndex((row) =>
    row.some((cell) => cleanText(cell) === "MacAddress")
  );
  if (headerIndex === -1) {
    return {
      success: false,
      error: "Kolom MacAddress tidak ditemukan. Pastikan ini file export ONU List dari OLT.",
    };
  }

  const header = sheetRows[headerIndex].map(cleanText);
  const missing = REQUIRED_COLUMNS.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    return { success: false, error: `Kolom wajib tidak ada: ${missing.join(", ")}.` };
  }

  const col = (row: unknown[], name: string) => {
    const index = header.indexOf(name);
    return index === -1 ? null : row[index];
  };

  const rows: OnuRow[] = [];
  for (const row of sheetRows.slice(headerIndex + 1)) {
    const onuId = cleanText(col(row, "Id"));
    const mac = cleanText(col(row, "MacAddress")).toUpperCase();
    if (!onuId || !MAC_PATTERN.test(mac)) continue;

    rows.push({
      onuId,
      pon: onuId.split(":")[0],
      mac,
      status: cleanText(col(row, "Status")),
      rxPower: toNumber(col(row, "RxPower")),
      txPower: toNumber(col(row, "TxPower")),
      distance: toNumber(col(row, "Distance")),
      temperature: toNumber(col(row, "Temperature")),
      offlineReason: cleanText(col(row, "OfflineReason")) || null,
    });
  }

  if (rows.length === 0) {
    return { success: false, error: "Tidak ada data ONU di file ini." };
  }

  return { success: true, rows };
}

// Id di export Hioso diawali non-breaking space (" 0/1:7").
function cleanText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/ /g, " ").trim();
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const parsed = Number(cleanText(value));
  return cleanText(value) !== "" && Number.isFinite(parsed) ? parsed : null;
}
