import { useState, useEffect, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Store,
  Package,
  DollarSign,
  Star,
  Settings,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Download,
  Wallet,
  Eye,
  Clock,
  Sparkles,
} from "lucide-react";

function formatRp(amount: number): string {
  return `Rp ${Math.round(Number(amount || 0)).toLocaleString("id-ID")}`;
}

const NEXT_MERCHANT_STAGE: Record<string, { next: string; label: string } | undefined> = {
  "diterima laundry": { next: "sedang dicuci", label: "Mulai Cuci" },
  "sedang dicuci": { next: "sedang dikeringkan", label: "Keringkan" },
  "sedang dikeringkan": { next: "sedang disetrika", label: "Setrika" },
  "sedang disetrika": { next: "siap dikirim", label: "Siap Dikirim" },
};

export default function MerchantDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"orders" | "layanan" | "profile" | "finance" | "reviews">("orders");
  const [orderFilter, setOrderFilter] = useState<"baru" | "diproses" | "selesai" | "ditolak">("baru");
  const [isLoading, setIsLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [layanan, setLayanan] = useState<any[]>([]);
  const [finance, setFinance] = useState<any>(null);
  const [reviewsData, setReviewsData] = useState<{ averageRating: number; totalReviews: number; reviews: any[] }>({
    averageRating: 0,
    totalReviews: 0,
    reviews: [],
  });
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Layanan Form
  const [editingLayanan, setEditingLayanan] = useState<any>(null);
  const [layananForm, setLayananForm] = useState({
    nama_layanan: "",
    deskripsi: "",
    harga_per_kg: "",
    estimasi_hari: "2",
  });

  // Profile Form
  const [profileForm, setProfileForm] = useState({
    nama_laundry: "",
    alamat: "",
    jam_operasional: "",
    deskripsi: "",
    status_aktif: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Payout Form
  const [payoutForm, setPayoutForm] = useState({
    jumlah: "",
    bank_name: "BCA",
    account_number: "",
    account_holder: "",
  });
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Export CSV filter
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("token");
    const user = JSON.parse(localStorage.getItem("user") || "null");
    const role = (user?.role_key || user?.role || "").toString().toUpperCase();
    if (!token || (role !== "MERCHANT" && role !== "ADMIN_LAUNDRY")) {
      toast.error("Halaman ini khusus untuk akun Merchant / Admin Laundry.");
      navigate("/login");
      return;
    }
    fetchAll();
  }, []);

  const fetchAll = async () => {
    try {
      setIsLoading(true);
      const [statsRes, ordersRes, layananRes, financeRes, reviewsRes] = await Promise.all([
        api.get("/merchant/stats"),
        api.get("/merchant/orders"),
        api.get("/merchant/layanan"),
        api.get("/merchant/finance"),
        api.get("/merchant/reviews"),
      ]);
      setStats(statsRes.data);
      setOrders(ordersRes.data || []);
      setLayanan(layananRes.data || []);
      setFinance(financeRes.data);
      setReviewsData(reviewsRes.data || { averageRating: 0, totalReviews: 0, reviews: [] });

      if (statsRes.data?.mitra) {
        const m = statsRes.data.mitra;
        setProfileForm({
          nama_laundry: m.nama_laundry || "",
          alamat: m.alamat || "",
          jam_operasional: m.jam_operasional || "",
          deskripsi: m.deskripsi || "",
          status_aktif: Boolean(m.status_aktif),
        });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal memuat data panel Merchant");
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId: number, status: string, keterangan?: string) => {
    try {
      setBusyId(orderId);
      await api.patch(`/merchant/orders/${orderId}/status`, { status, keterangan });
      toast.success(`Status pesanan diperbarui ke "${status}"`);
      await fetchAll();
      if (selectedOrder?.id_order === orderId) {
        setSelectedOrder(null);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal memperbarui status pesanan");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveLayanan = async (e: FormEvent) => {
    e.preventDefault();
    if (!layananForm.nama_layanan.trim() || !layananForm.harga_per_kg) {
      toast.error("Nama layanan dan harga per kg wajib diisi.");
      return;
    }
    const harga = Number(layananForm.harga_per_kg);
    const estimasi = Number(layananForm.estimasi_hari || 1);
    if (!Number.isFinite(harga) || harga <= 0) {
      toast.error("Harga per kg harus lebih besar dari 0.");
      return;
    }
    if (!Number.isFinite(estimasi) || estimasi < 1) {
      toast.error("Estimasi hari minimal 1 hari.");
      return;
    }
    try {
      const payload = {
        nama_layanan: layananForm.nama_layanan,
        deskripsi: layananForm.deskripsi,
        harga_per_kg: Number(layananForm.harga_per_kg),
        estimasi_hari: Number(layananForm.estimasi_hari || 1),
      };
      if (editingLayanan) {
        await api.put(`/merchant/layanan/${editingLayanan.id_layanan}`, payload);
        toast.success("Layanan berhasil diperbarui.");
      } else {
        await api.post("/merchant/layanan", payload);
        toast.success("Layanan baru berhasil ditambahkan.");
      }
      setEditingLayanan(null);
      setLayananForm({ nama_layanan: "", deskripsi: "", harga_per_kg: "", estimasi_hari: "2" });
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal menyimpan layanan");
    }
  };

  const handleDeleteLayanan = async (id: number) => {
    if (!window.confirm("Hapus layanan ini?")) return;
    try {
      await api.delete(`/merchant/layanan/${id}`);
      toast.success("Layanan berhasil dihapus.");
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal menghapus layanan");
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setSavingProfile(true);
      await api.put("/merchant/profile", profileForm);
      toast.success("Profil usaha laundry berhasil disimpan.");
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal menyimpan profil usaha");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestPayout = async (e: FormEvent) => {
    e.preventDefault();
    const nominal = Number(payoutForm.jumlah);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      toast.error("Nominal pencairan harus lebih besar dari 0.");
      return;
    }
    try {
      setSubmittingPayout(true);
      await api.post("/payouts", {
        jumlah: Number(payoutForm.jumlah),
        bank_name: payoutForm.bank_name,
        account_number: payoutForm.account_number,
        account_holder: payoutForm.account_holder,
      });
      toast.success("Pengajuan pencairan dana berhasil dikirim ke Super Admin.");
      setPayoutForm({ jumlah: "", bank_name: "BCA", account_number: "", account_holder: "" });
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal mengajukan pencairan dana");
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const params = new URLSearchParams();
      if (reportFrom) params.set("from", reportFrom);
      if (reportTo) params.set("to", reportTo);
      const res = await api.get(`/reports/export?${params.toString()}`, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `laporan-merchant-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Laporan CSV berhasil diunduh.");
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal mengekspor laporan CSV");
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === "baru") return o.status_order === "menunggu konfirmasi merchant";
    if (orderFilter === "diproses") {
      return [
        "menunggu pickup",
        "dijemput kurir",
        "diterima laundry",
        "sedang dicuci",
        "sedang dikeringkan",
        "sedang disetrika",
        "siap dikirim",
        "dalam pengantaran",
      ].includes(o.status_order);
    }
    if (orderFilter === "selesai") return ["selesai", "selesai diterima"].includes(o.status_order);
    return ["ditolak merchant", "dibatalkan"].includes(o.status_order);
  });

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-blue-600 rounded-2xl text-white shadow-md shadow-blue-200">
            <Store className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold text-slate-900">
                {stats?.mitra?.nama_laundry || "Panel Merchant"}
              </h1>
              <Badge className={profileForm.status_aktif ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>
                {profileForm.status_aktif ? "BUKA" : "TUTUP"}
              </Badge>
            </div>
            <p className="text-sm text-slate-500">
              Admin Laundry • Kelola pesanan, proses cuci, layanan, keuangan & ulasan pelanggan
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={fetchAll} className="gap-2">
            <RefreshCw className="w-4 h-4" /> Refresh
          </Button>
          <Button onClick={handleExportCsv} className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
            <Download className="w-4 h-4" /> Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-100 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Total Pesanan</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">{stats?.totalOrders ?? 0}</p>
              <p className="text-xs text-blue-600 mt-1">
                {orders.filter((o) => o.status_order === "menunggu konfirmasi merchant").length} menunggu konfirmasi
              </p>
            </div>
            <Package className="w-8 h-8 text-blue-500 opacity-80" />
          </CardContent>
        </Card>
        <Card className="border-slate-100 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Saldo Tersedia</p>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                {formatRp(finance?.wallet?.saldo_tersedia || 0)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tertahan: {formatRp(finance?.wallet?.saldo_tertahan || 0)}
              </p>
            </div>
            <Wallet className="w-8 h-8 text-emerald-500 opacity-80" />
          </CardContent>
        </Card>
        <Card className="border-slate-100 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Pendapatan Bersih</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">
                {formatRp(finance?.wallet?.total_pendapatan || 0)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Komisi Platform: {formatRp(finance?.wallet?.total_komisi || 0)}
              </p>
            </div>
            <DollarSign className="w-8 h-8 text-blue-600 opacity-80" />
          </CardContent>
        </Card>
        <Card className="border-slate-100 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Rating Mitra</p>
              <p className="text-2xl font-extrabold text-amber-500 mt-1">
                {reviewsData.averageRating.toFixed(1)} ★
              </p>
              <p className="text-xs text-slate-500 mt-1">{reviewsData.totalReviews} ulasan pelanggan</p>
            </div>
            <Star className="w-8 h-8 text-amber-400 fill-amber-400 opacity-90" />
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-xl border border-slate-100 shadow-sm">
        {[
          { key: "orders", label: "Pesanan", icon: Package },
          { key: "layanan", label: "Layanan & Harga", icon: Sparkles },
          { key: "profile", label: "Profil Usaha", icon: Settings },
          { key: "finance", label: "Keuangan & Payout", icon: Wallet },
          { key: "reviews", label: `Rating & Ulasan (${reviewsData.totalReviews})`, icon: Star },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                active ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORDERS */}
      {activeTab === "orders" && (
        <Card className="border-slate-100 shadow-sm">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>Manajemen Pesanan Laundry</CardTitle>
              <CardDescription>Konfirmasi pesanan baru dan perbarui tahap pengerjaan cucian</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { key: "baru", label: "Baru" },
                { key: "diproses", label: "Diproses" },
                { key: "selesai", label: "Selesai" },
                { key: "ditolak", label: "Ditolak/Batal" },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setOrderFilter(f.key as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    orderFilter === f.key ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {filteredOrders.length === 0 ? (
              <div className="text-center py-10 text-slate-400">
                <Clock className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p>Tidak ada pesanan pada kategori ini.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Kode</TableHead>
                      <TableHead>Pelanggan</TableHead>
                      <TableHead>Layanan / Berat</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.map((o) => {
                      const nextStage = NEXT_MERCHANT_STAGE[o.status_order];
                      return (
                        <TableRow key={o.id_order}>
                          <TableCell className="font-mono font-bold text-blue-600">#{o.kode_order}</TableCell>
                          <TableCell>
                            <div className="font-semibold text-slate-800">{o.user?.nama || "-"}</div>
                            <div className="text-xs text-slate-400 truncate max-w-[200px]">{o.alamat_pickup}</div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{o.layanan?.nama_layanan || "-"}</div>
                            <div className="text-xs text-slate-500">
                              {o.berat_kg} Kg {o.jenis_pakaian ? `• ${o.jenis_pakaian}` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="font-bold">{formatRp(o.total_bayar)}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="capitalize">
                              {o.status_order}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right space-x-2">
                            <Button variant="ghost" size="sm" onClick={() => setSelectedOrder(o)}>
                              <Eye className="w-4 h-4" />
                            </Button>
                            {o.status_order === "menunggu konfirmasi merchant" && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busyId === o.id_order}
                                  onClick={() => handleUpdateOrderStatus(o.id_order, "menunggu pickup", "Pesanan diterima oleh Merchant.")}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  <CheckCircle2 className="w-4 h-4 mr-1" /> Terima
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={busyId === o.id_order}
                                  onClick={() => handleUpdateOrderStatus(o.id_order, "ditolak merchant", "Pesanan ditolak oleh Merchant.")}
                                >
                                  <XCircle className="w-4 h-4 mr-1" /> Tolak
                                </Button>
                              </>
                            )}
                            {nextStage && (
                              <Button
                                size="sm"
                                disabled={busyId === o.id_order}
                                onClick={() => handleUpdateOrderStatus(o.id_order, nextStage.next)}
                                className="bg-blue-600 hover:bg-blue-700 text-white"
                              >
                                {nextStage.label}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">Detail Pesanan #{selectedOrder.kode_order}</h3>
              <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-slate-400 text-xs">Pelanggan</p>
                <p className="font-bold">{selectedOrder.user?.nama}</p>
              </div>
              <div>
                <p className="text-slate-400 text-xs">Status</p>
                <p className="font-bold capitalize text-blue-600">{selectedOrder.status_order}</p>
              </div>
              <div>
                <p className="text-slate-400 text-xs">Layanan & Berat</p>
                <p className="font-semibold">{selectedOrder.layanan?.nama_layanan} ({selectedOrder.berat_kg} Kg)</p>
              </div>
              <div>
                <p className="text-slate-400 text-xs">Detail Pakaian</p>
                <p className="font-semibold">
                  {selectedOrder.jenis_pakaian || "-"} • {selectedOrder.jumlah_item || "-"} item •{" "}
                  {selectedOrder.tingkat_kekotoran || "-"}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-400 text-xs">Alamat Penjemputan</p>
                <p className="font-medium">{selectedOrder.alamat_pickup}</p>
              </div>
              <div>
                <p className="text-slate-400 text-xs">Pembayaran</p>
                <p className="font-semibold">
                  {selectedOrder.metode_pembayaran} ({selectedOrder.pembayaran?.status_pembayaran || "belum bayar"})
                </p>
              </div>
              <div>
                <p className="text-slate-400 text-xs">Total Bayar</p>
                <p className="font-extrabold text-blue-600">{formatRp(selectedOrder.total_bayar)}</p>
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <Button variant="outline" onClick={() => setSelectedOrder(null)}>Tutup</Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LAYANAN */}
      {activeTab === "layanan" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle>{editingLayanan ? "Edit Layanan" : "Tambah Layanan Baru"}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveLayanan} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-600">Nama Layanan</label>
                  <Input
                    value={layananForm.nama_layanan}
                    onChange={(e) => setLayananForm({ ...layananForm, nama_layanan: e.target.value })}
                    placeholder="Cuci Komplit Express"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Harga per Kg (Rp)</label>
                  <Input
                    type="number"
                    value={layananForm.harga_per_kg}
                    onChange={(e) => setLayananForm({ ...layananForm, harga_per_kg: e.target.value })}
                    placeholder="8000"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Estimasi (Hari)</label>
                  <Input
                    type="number"
                    value={layananForm.estimasi_hari}
                    onChange={(e) => setLayananForm({ ...layananForm, estimasi_hari: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Deskripsi</label>
                  <Input
                    value={layananForm.deskripsi}
                    onChange={(e) => setLayananForm({ ...layananForm, deskripsi: e.target.value })}
                    placeholder="Cuci + kering + setrika wangi"
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white flex-1 gap-1">
                    <Plus className="w-4 h-4" /> {editingLayanan ? "Simpan Perubahan" : "Tambah"}
                  </Button>
                  {editingLayanan && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingLayanan(null);
                        setLayananForm({ nama_layanan: "", deskripsi: "", harga_per_kg: "", estimasi_hari: "2" });
                      }}
                    >
                      Batal
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle>Daftar Layanan Laundry ({layanan.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Layanan</TableHead>
                    <TableHead>Harga/Kg</TableHead>
                    <TableHead>Estimasi</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {layanan.map((l) => (
                    <TableRow key={l.id_layanan}>
                      <TableCell>
                        <div className="font-bold text-slate-800">{l.nama_layanan}</div>
                        <div className="text-xs text-slate-400">{l.deskripsi}</div>
                      </TableCell>
                      <TableCell className="font-semibold text-blue-600">{formatRp(l.harga_per_kg)}</TableCell>
                      <TableCell>{l.estimasi_hari} hari</TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingLayanan(l);
                            setLayananForm({
                              nama_layanan: l.nama_layanan,
                              deskripsi: l.deskripsi || "",
                              harga_per_kg: String(l.harga_per_kg),
                              estimasi_hari: String(l.estimasi_hari || 1),
                            });
                          }}
                        >
                          <Edit3 className="w-4 h-4" />
                        </Button>
                        <Button size="sm" variant="ghost" className="text-red-500" onClick={() => handleDeleteLayanan(l.id_layanan)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: PROFILE */}
      {activeTab === "profile" && (
        <Card className="border-slate-100 shadow-sm max-w-2xl">
          <CardHeader>
            <CardTitle>Profil & Operasional Laundry</CardTitle>
            <CardDescription>Perbarui informasi toko dan status buka/tutup secara real-time</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-blue-50/60 rounded-xl border border-blue-100">
                <div>
                  <p className="font-bold text-slate-800">Status Operasional Toko</p>
                  <p className="text-xs text-slate-500">Jika ditutup, pelanggan tidak dapat memilih laundry ini</p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileForm({ ...profileForm, status_aktif: !profileForm.status_aktif })}
                  className={`px-4 py-2 rounded-xl font-bold text-sm cursor-pointer ${
                    profileForm.status_aktif ? "bg-emerald-600 text-white" : "bg-red-500 text-white"
                  }`}
                >
                  {profileForm.status_aktif ? "TOKO BUKA" : "TOKO TUTUP"}
                </button>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">Nama Laundry</label>
                <Input
                  value={profileForm.nama_laundry}
                  onChange={(e) => setProfileForm({ ...profileForm, nama_laundry: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">Alamat Lengkap</label>
                <Input
                  value={profileForm.alamat}
                  onChange={(e) => setProfileForm({ ...profileForm, alamat: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">Jam Operasional</label>
                <Input
                  value={profileForm.jam_operasional}
                  onChange={(e) => setProfileForm({ ...profileForm, jam_operasional: e.target.value })}
                  placeholder="07:00 - 21:00 WIB"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">Deskripsi</label>
                <Input
                  value={profileForm.deskripsi}
                  onChange={(e) => setProfileForm({ ...profileForm, deskripsi: e.target.value })}
                />
              </div>
              <Button type="submit" disabled={savingProfile} className="bg-blue-600 hover:bg-blue-700 text-white">
                {savingProfile ? "Menyimpan..." : "Simpan Profil Usaha"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* TAB 4: FINANCE & PAYOUT */}
      {activeTab === "finance" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-slate-100 shadow-sm">
              <CardHeader>
                <CardTitle>Ajukan Pencairan Dana (Payout)</CardTitle>
                <CardDescription>
                  Saldo tersedia: <strong className="text-emerald-600">{formatRp(finance?.wallet?.saldo_tersedia || 0)}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRequestPayout} className="space-y-3">
                  <Input
                    type="number"
                    placeholder="Nominal pencairan (Rp)"
                    value={payoutForm.jumlah}
                    onChange={(e) => setPayoutForm({ ...payoutForm, jumlah: e.target.value })}
                    required
                  />
                  <Input
                    placeholder="Nama Bank (mis. BCA / Mandiri)"
                    value={payoutForm.bank_name}
                    onChange={(e) => setPayoutForm({ ...payoutForm, bank_name: e.target.value })}
                    required
                  />
                  <Input
                    placeholder="Nomor Rekening"
                    value={payoutForm.account_number}
                    onChange={(e) => setPayoutForm({ ...payoutForm, account_number: e.target.value })}
                    required
                  />
                  <Input
                    placeholder="Nama Pemilik Rekening"
                    value={payoutForm.account_holder}
                    onChange={(e) => setPayoutForm({ ...payoutForm, account_holder: e.target.value })}
                    required
                  />
                  <Button type="submit" disabled={submittingPayout} className="bg-blue-600 hover:bg-blue-700 text-white w-full">
                    {submittingPayout ? "Mengirim..." : "Ajukan Pencairan"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-slate-100 shadow-sm">
              <CardHeader>
                <CardTitle>Export Laporan Keuangan (CSV)</CardTitle>
                <CardDescription>Filter rentang tanggal untuk mengunduh laporan transaksi mitra</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Dari Tanggal</label>
                    <Input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Sampai Tanggal</label>
                    <Input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
                  </div>
                </div>
                <Button onClick={handleExportCsv} className="bg-blue-600 hover:bg-blue-700 text-white w-full gap-2">
                  <Download className="w-4 h-4" /> Unduh Laporan CSV
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle>Riwayat Pencairan & Mutasi Ledger</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Bank / Rekening</TableHead>
                    <TableHead>Nominal</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(finance?.payouts || []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-slate-400">
                        Belum ada pengajuan pencairan dana.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (finance?.payouts || []).map((p: any) => (
                      <TableRow key={p.id_payout}>
                        <TableCell>#{p.id_payout}</TableCell>
                        <TableCell>
                          {p.bank_name} - {p.account_number} ({p.account_holder})
                        </TableCell>
                        <TableCell className="font-bold">{formatRp(p.jumlah)}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{p.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: REVIEWS (READ-ONLY) */}
      {activeTab === "reviews" && (
        <Card className="border-slate-100 shadow-sm">
          <CardHeader>
            <CardTitle>Rating & Ulasan Pelanggan</CardTitle>
            <CardDescription>
              Rata-rata <strong>{reviewsData.averageRating.toFixed(1)} ★</strong> dari {reviewsData.totalReviews} ulasan
              (read-only, dimoderasi oleh Super Admin)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {reviewsData.reviews.length === 0 ? (
              <p className="text-center py-8 text-slate-400">Belum ada ulasan dari pelanggan.</p>
            ) : (
              reviewsData.reviews.map((r) => (
                <div key={r.id_ulasan} className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">{r.user?.nama || "Pelanggan"}</span>
                    <span className="text-amber-500 font-bold">{"★".repeat(r.rating)} ({r.rating}/5)</span>
                  </div>
                  <p className="text-sm text-slate-600">{r.komentar || "Tanpa komentar."}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
