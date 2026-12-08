import type { Role } from "../domain/types";

export function canManageAccounts(role: Role): boolean {
  return role === "pemilik";
}

export function canManageWilayah(role: Role): boolean {
  return role === "pemilik";
}

export function canViewOdp(role: Role): boolean {
  return role === "pemilik" || role === "admin";
}

export function canCreateOdp(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canEditOdp(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canDeleteOdp(role: Role): boolean {
  return role === "pemilik";
}

export function canViewPelanggan(role: Role): boolean {
  return role === "pemilik" || role === "admin";
}

// DC perlu lihat Pelanggan yang sedang diisolir supaya bisa tetap
// ditagih di lapangan, meskipun DC tidak dikasih akses "Kelola
// Pelanggan" (canViewPelanggan) secara umum.
export function canViewIsolirMonitor(role: Role): boolean {
  return role === "pemilik" || role === "admin" || role === "dc";
}

export function canCreatePelanggan(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canDeletePelanggan(role: Role): boolean {
  return role === "pemilik";
}

export function canEditPelanggan(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canEditPelangganHarga(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canExportPelanggan(role: Role): boolean {
  return role === "pemilik";
}

export function canMarkSudahBayarBulanIni(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canManageIsolir(role: Role): boolean {
  return role === "pemilik";
}

export function canManageMikrotikUsername(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canManagePaket(role: Role): boolean {
  return role === "pemilik";
}

export function canManagePelangganStatus(role: Role): boolean {
  return role === "pemilik";
}

export function canCreateTiket(role: Role): boolean {
  return role === "admin";
}

export function canViewAllTiket(role: Role): boolean {
  return role === "pemilik" || role === "admin";
}

export function canViewLaporanPerforma(role: Role): boolean {
  return role === "pemilik";
}

export function canViewLaporanKeuangan(role: Role): boolean {
  return role === "pemilik";
}

export function canSubmitCuti(role: Role): boolean {
  return role === "teknisi";
}

export function canViewPengajuanCuti(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canDeletePengajuanCuti(role: Role): boolean {
  return role === "admin" || role === "pemilik";
}

export function canTriggerWaBlast(role: Role): boolean {
  return role === "pemilik" || role === "system";
}

export function canResetTiketData(role: Role): boolean {
  return role === "pemilik";
}

export function canViewPenagihanDc(role: Role): boolean {
  return role === "dc";
}

export function canApproveSetoranDc(role: Role): boolean {
  return role === "pemilik";
}

export function canManagePrioritasDc(role: Role): boolean {
  return role === "pemilik";
}

// OLT melayani semua ODP lintas Wilayah, jadi Admin ikut lihat ringkasan
// kapasitas PON (berguna sebelum bikin Tiket Instalasi), tapi upload
// export OLT -- yang sekalian baca PPP aktif dari Mikrotik -- cuma Pemilik.
export function canViewDataOlt(role: Role): boolean {
  return role === "pemilik" || role === "admin";
}

export function canUploadDataOlt(role: Role): boolean {
  return role === "pemilik";
}
