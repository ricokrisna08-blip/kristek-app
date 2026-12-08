import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../lib/supabase";
import { ScreenHeader } from "../components/ScreenHeader";
import type { UserProfile } from "../auth/profile";
import { canUploadDataOlt } from "../auth/permissions";
import { getLatestOltSnapshot, type LatestOltSnapshot } from "../olt/getLatestOltSnapshot";
import { importOltSnapshot } from "../olt/importOltSnapshot";
import { RX_LEMAH_DBM, summarizeOlt, type SnapshotRow } from "../olt/summarizeOlt";
import { formatRelativeTanggal } from "../tiket/formatRelativeTanggal";

type Props = {
  profile: UserProfile;
  onBack: () => void;
};

type Tab = "pon" | "odp" | "cari" | "cek";

const TABS: Array<{ key: Tab; label: string }> = [
  { key: "pon", label: "Kapasitas PON" },
  { key: "odp", label: "PON per ODP" },
  { key: "cari", label: "Cari Pelanggan" },
  { key: "cek", label: "Perlu Dicek" },
];

// Batas aman ONU aktif per PON. EPON umumnya 64 ONU per port; cek angka
// "Max ONU" di dashboard Hioso kalau firmware OLT-nya mengizinkan lebih.
const BATAS_ONU_PER_PON = 64;
// Kapasitas downstream satu port EPON kira-kira 1 Gbps, dipakai bersama.
const KAPASITAS_PON_MBPS = 1000;

export function DataOltScreen({ profile, onBack }: Props) {
  const [snapshot, setSnapshot] = useState<LatestOltSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pon");
  const [searchQuery, setSearchQuery] = useState("");

  const reload = useCallback(async () => {
    setSnapshot(await getLatestOltSnapshot(supabase));
  }, []);

  useEffect(() => {
    setIsLoading(true);
    reload().then(() => setIsLoading(false));
  }, [reload]);

  const summary = useMemo(() => (snapshot ? summarizeOlt(snapshot.rows) : null), [snapshot]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!snapshot || !query) return [];
    return snapshot.rows.filter(
      (row) =>
        row.pelangganNama?.toLowerCase().includes(query) ||
        row.pppUsername?.toLowerCase().includes(query) ||
        row.mac.toLowerCase().includes(query) ||
        row.onuId.includes(query)
    );
  }, [snapshot, searchQuery]);

  // Upload cuma lewat web: export OLT ada di laptop yang terhubung ke
  // jaringan MGMT, dan app native belum punya document picker.
  function handlePickFile() {
    setError(null);
    setUploadMessage(null);
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xlsx,.xls";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setIsUploading(true);
      const result = await importOltSnapshot(supabase, file.name, await file.arrayBuffer());
      setIsUploading(false);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setUploadMessage(
        `${result.totalOnu} ONU (${result.onuUp} Up), ${result.pppAktif} PPP aktif, ${result.cocokPelanggan} cocok ke Pelanggan.`
      );
      await reload();
    };
    input.click();
  }

  const subtitle = snapshot
    ? `Data ${formatRelativeTanggal(snapshot.uploadedAt)} · ${snapshot.fileName}`
    : "Belum ada data OLT";

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Data OLT" subtitle={subtitle} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.container}>
        {canUploadDataOlt(profile.role) ? (
          Platform.OS === "web" ? (
            <TouchableOpacity
              style={[styles.uploadButton, isUploading && styles.disabled]}
              onPress={handlePickFile}
              disabled={isUploading}
            >
              <Text style={styles.uploadButtonText}>
                {isUploading ? "Memproses..." : "⬆️ Upload Export OLT (.xlsx)"}
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.hint}>Upload export OLT lewat versi web app.</Text>
          )
        ) : null}

        {uploadMessage ? <Text style={styles.success}>✅ {uploadMessage}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {isLoading ? (
          <ActivityIndicator style={styles.loading} />
        ) : !summary ? (
          <Text style={styles.emptyText}>
            Belum ada data. Export "All ONU List" dari dashboard OLT, lalu upload di sini.
          </Text>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
              {TABS.map((t) => (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.tab, tab === t.key && styles.tabActive]}
                  onPress={() => setTab(t.key)}
                >
                  <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {tab === "pon"
              ? summary.perPon.map((pon) => {
                  const level = kapasitasLevel(pon.up, pon.bandwidthMbps);
                  return (
                    <View key={pon.pon} style={[styles.card, styles[`card_${level}`]]}>
                      <Text style={styles.cardTitle}>
                        PON {pon.pon} {LEVEL_ICON[level]}
                      </Text>
                      <Text style={styles.cardBig}>
                        {pon.up} / {BATAS_ONU_PER_PON} ONU aktif
                      </Text>
                      <Text style={styles.cardMeta}>
                        Terdaftar {pon.terdaftar} · Down {pon.down}
                      </Text>
                      <Text style={styles.cardMeta}>
                        Paket aktif {pon.bandwidthMbps} / {KAPASITAS_PON_MBPS} Mbps
                      </Text>
                      <Text style={styles.cardMeta}>
                        RX rata-rata {pon.rxRataRata ?? "-"} dBm · {pon.rxLemah} ONU di bawah{" "}
                        {RX_LEMAH_DBM}
                      </Text>
                    </View>
                  );
                })
              : null}

            {tab === "odp" ? (
              summary.perOdp.length === 0 ? (
                <Text style={styles.emptyText}>Belum ada ONU yang cocok ke Pelanggan ber-ODP.</Text>
              ) : (
                summary.perOdp.map((odp) => (
                  <View
                    key={odp.odpLabel}
                    style={[styles.card, odp.campur ? styles.card_kuning : null]}
                  >
                    <Text style={styles.cardTitle}>{odp.odpLabel}</Text>
                    <Text style={styles.cardBig}>PON {odp.ponUtama}</Text>
                    <Text style={styles.cardMeta}>
                      {Object.entries(odp.jumlahPerPon)
                        .map(([pon, jumlah]) => `PON ${pon}: ${jumlah} ONU`)
                        .join(" · ")}
                    </Text>
                    {odp.campur ? (
                      <Text style={styles.warning}>
                        ⚠️ Pelanggan ODP ini tersebar di beberapa PON — cek jalur atau data ODP
                        Pelanggan.
                      </Text>
                    ) : null}
                  </View>
                ))
              )
            ) : null}

            {tab === "cari" ? (
              <>
                <View style={styles.searchBox}>
                  <Text style={styles.searchIcon}>🔍</Text>
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Nama, username PPPoE, MAC, atau Id ONU"
                    placeholderTextColor="#9ca3af"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                </View>
                {searchResults.map((row) => (
                  <OnuCard key={row.onuId} row={row} />
                ))}
                {searchQuery && searchResults.length === 0 ? (
                  <Text style={styles.emptyText}>Tidak ada ONU yang cocok.</Text>
                ) : null}
              </>
            ) : null}

            {tab === "cek" ? (
              <>
                <Section
                  title={`Sinyal lemah (RX < ${RX_LEMAH_DBM} dBm)`}
                  rows={summary.rxLemah}
                />
                <Section
                  title="ONU Up tanpa pemilik"
                  note="Biasanya ONU bridge yang PPPoE-nya dial dari router Pelanggan — cek di lokasi."
                  rows={summary.onuUpTanpaPelanggan}
                />
                <Section
                  title="PPPoE tidak cocok ke Pelanggan di app"
                  note="Username Mikrotik Pelanggan di app beda/typo, atau Pelanggan belum diinput. Auto-isolir tidak jalan untuk mereka."
                  rows={summary.pppTanpaPelangganApp}
                />
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

type Level = "hijau" | "kuning" | "merah";

const LEVEL_ICON: Record<Level, string> = { hijau: "✅", kuning: "⚠️", merah: "🔴" };

function kapasitasLevel(onuUp: number, bandwidthMbps: number): Level {
  const ratio = Math.max(onuUp / BATAS_ONU_PER_PON, bandwidthMbps / KAPASITAS_PON_MBPS);
  if (ratio >= 0.9) return "merah";
  if (ratio >= 0.75) return "kuning";
  return "hijau";
}

function OnuCard({ row }: { row: SnapshotRow }) {
  const lemah = row.rxPower !== null && row.rxPower < RX_LEMAH_DBM;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{row.pelangganNama ?? row.pppUsername ?? "Tanpa pemilik"}</Text>
      <Text style={styles.cardBig}>
        PON {row.pon} · ONU {row.onuId}
      </Text>
      <Text style={styles.cardMeta}>
        {[row.odpLabel, row.pppUsername, row.mac].filter(Boolean).join(" · ")}
      </Text>
      <Text style={[styles.cardMeta, lemah && styles.rxLemah]}>
        {row.status === "Up" ? "🟢 Up" : "⚫ Down"} · RX {row.rxPower ?? "-"} dBm
      </Text>
    </View>
  );
}

function Section({ title, note, rows }: { title: string; note?: string; rows: SnapshotRow[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {title} ({rows.length})
      </Text>
      {note ? <Text style={styles.hint}>{note}</Text> : null}
      {rows.map((row) => (
        <OnuCard key={row.onuId} row={row} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  container: {
    padding: 16,
  },
  uploadButton: {
    backgroundColor: "#1D4ED8",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 12,
  },
  uploadButtonText: {
    color: "#fff",
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.7,
  },
  success: {
    color: "#166534",
    marginBottom: 12,
  },
  error: {
    color: "#DC2626",
    marginBottom: 12,
  },
  hint: {
    fontSize: 12,
    color: "#6b7280",
    marginBottom: 8,
  },
  loading: {
    marginTop: 24,
  },
  emptyText: {
    color: "#6b7280",
    textAlign: "center",
    marginTop: 24,
  },
  tabs: {
    marginBottom: 12,
    flexGrow: 0,
  },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: "#f3f4f6",
    marginRight: 8,
  },
  tabActive: {
    backgroundColor: "#1D4ED8",
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#374151",
  },
  tabTextActive: {
    color: "#fff",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f3f4f6",
    borderRadius: 24,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  searchIcon: {
    fontSize: 14,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    color: "#111827",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    padding: 14,
    marginBottom: 10,
  },
  card_hijau: {
    borderColor: "#86EFAC",
  },
  card_kuning: {
    borderColor: "#FCD34D",
    backgroundColor: "#FFFBEB",
  },
  card_merah: {
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
  },
  cardBig: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4ED8",
    marginTop: 4,
  },
  cardMeta: {
    fontSize: 12,
    color: "#6b7280",
    marginTop: 2,
  },
  rxLemah: {
    color: "#DC2626",
    fontWeight: "700",
  },
  warning: {
    fontSize: 12,
    color: "#B45309",
    marginTop: 6,
    fontWeight: "600",
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
});
