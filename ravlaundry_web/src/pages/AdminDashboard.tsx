import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Users,
  Package,
  TrendingUp,
  CheckCircle,
  Clock,
  RotateCcw,
  Search,
  DollarSign,
  AlertCircle,
  Loader2,
  Store,
  Truck,
  ShieldAlert,
  BadgeCheck,
  CreditCard,
} from "lucide-react";
import api from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { id } from "date-fns/locale";

interface Stats {
  totalUsers: number;
  totalKurirs: number;
  totalMerchants: number;
  totalOrders: number;
  pending: number;
  active: number;
  completed: number;
  platformRevenue: number;
  revenue: { harian: number; mingguan: number; bulanan: number };
}

function formatRp(amount: number): string {
  return `Rp ${(amount || 0).toLocaleString("id-ID")}`;
}

export default function AdminDashboard() {
  const [orders, setOrders] = useState<any[]>([]);
  const [merchants, setMerchants] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [kurirs, setKurirs] = useState<any[]>([]);
  const [financeData, setFinanceData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"orders" | "merchants" | "users" | "kurirs" | "finance">("orders");
  const [stats, setStats] = useState<Stats>({
    totalUsers: 0,
    totalKurirs: 0,
    totalMerchants: 0,
    totalOrders: 0,
    pending: 0,
    active: 0,
    completed: 0,
    platformRevenue: 0,
    revenue: { harian: 0, mingguan: 0, bulanan: 0 },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetchAll();
  }, []);

  const fetchAll = async () => {
    try {
      setIsLoading(true);
      const [ordersRes, statsRes, merchantsRes, usersRes, kurirsRes, financeRes] = await Promise.all([
        api.get("/admin/orders"),
        api.get("/admin/stats"),
        api.get("/admin/merchants"),
        api.get("/admin/users"),
        api.get("/admin/kurirs"),
        api.get("/admin/finance"),
      ]);
      setOrders(ordersRes.data || []);
      setFinanceData(financeRes.data || null);
      setStats({
        totalUsers: statsRes.data?.totalUsers ?? 0,
        totalKurirs: statsRes.data?.totalKurirs ?? 0,
        totalMerchants: statsRes.data?.totalMerchants ?? 0,
        totalOrders: statsRes.data?.totalOrders ?? 0,
        pending: statsRes.data?.pending ?? 0,
        active: statsRes.data?.active ?? 0,
        completed: statsRes.data?.completed ?? 0,
        platformRevenue: statsRes.data?.platformRevenue ?? 0,
        revenue: statsRes.data?.revenue ?? { harian: 0, mingguan: 0, bulanan: 0 },
      });
      setMerchants(merchantsRes.data || []);
      setUsers(usersRes.data || []);
      setKurirs(kurirsRes.data || []);
    } catch (error) {
      toast.error("Gagal mengambil data dashboard Super Admin");
    } finally {
      setIsLoading(false);
    }
  };

  const cancelOrderIntervention = async (orderId: number, kodeOrder: string) => {
    const confirmed = window.confirm(
      `Batalkan pesanan #${kodeOrder} melalui intervensi kendala Super Admin?`
    );
    if (!confirmed) return;
    try {
      await api.patch(`/orders/${orderId}/status`, {
        status_order: "dibatalkan",
        keterangan: "Pesanan dibatalkan melalui intervensi kendala oleh Super Admin.",
      });
      toast.success(`Pesanan #${kodeOrder} berhasil dibatalkan.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Gagal membatalkan pesanan");
    }
  };

  const verifyPayment = async (orderId: number, kodeOrder: string) => {
    try {
      await api.patch(`/orders/${orderId}/payment`, {
        status_pembayaran: "lunas",
      });
      toast.success(`Pembayaran #${kodeOrder} berhasil diverifikasi LUNAS.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Gagal memverifikasi pembayaran");
    }
  };

  const toggleMerchantVerify = async (merchantId: number, current: boolean) => {
    try {
      await api.patch(`/admin/merchants/${merchantId}/verify`, { status_verifikasi: !current });
      toast.success(!current ? "Mitra berhasil diverifikasi." : "Verifikasi mitra dicabut.");
      fetchAll();
    } catch {
      toast.error("Gagal memperbarui verifikasi mitra");
    }
  };

  const toggleMerchantActive = async (merchantId: number, current: boolean) => {
    try {
      await api.patch(`/admin/merchants/${merchantId}/status`, { status_aktif: !current });
      toast.success("Status operasional mitra diperbarui.");
      fetchAll();
    } catch {
      toast.error("Gagal memperbarui status mitra");
    }
  };

  const toggleUserActive = async (userId: number, current: boolean, roleLabel: "users" | "kurirs") => {
    try {
      await api.patch(`/admin/${roleLabel}/${userId}/status`, { status_aktif: !current });
      toast.success("Status akun berhasil diperbarui.");
      fetchAll();
    } catch {
      toast.error("Gagal memperbarui status akun");
    }
  };

  const handleApprovePayout = async (payoutId: number) => {
    const ref = window.prompt("Masukkan nomor referensi transfer manual (opsional):", `TRF-${Date.now().toString().slice(-6)}`);
    if (ref === null) return;
    try {
      await api.patch(`/admin/payouts/${payoutId}/approve`, { transfer_reference: ref });
      toast.success(`Pencairan #${payoutId} disetujui.`);
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal menyetujui pencairan");
    }
  };

  const handleRejectPayout = async (payoutId: number) => {
    const reason = window.prompt("Alasan penolakan pencairan:", "Data rekening belum valid");
    if (reason === null) return;
    try {
      await api.patch(`/admin/payouts/${payoutId}/reject`, { catatan_admin: reason });
      toast.info(`Pencairan #${payoutId} ditolak dan saldo dikembalikan.`);
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal menolak pencairan");
    }
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      "menunggu konfirmasi merchant": "bg-amber-100 text-amber-700",
      "menunggu pickup": "bg-orange-100 text-orange-700",
      "dijemput kurir": "bg-blue-100 text-blue-700",
      "diterima laundry": "bg-cyan-100 text-cyan-700",
      "sedang dicuci": "bg-indigo-100 text-indigo-700",
      "sedang dikeringkan": "bg-violet-100 text-violet-700",
      "sedang disetrika": "bg-purple-100 text-purple-700",
      "siap dikirim": "bg-teal-100 text-teal-700",
      "dalam pengantaran": "bg-sky-100 text-sky-700",
      selesai: "bg-emerald-100 text-emerald-700",
      diantar: "bg-sky-100 text-sky-700",
      "selesai diterima": "bg-emerald-100 text-emerald-700",
      "ditolak merchant": "bg-red-100 text-red-700",
      dibatalkan: "bg-rose-100 text-rose-700",
    };
    return (
      <Badge className={`${map[status] || "bg-slate-100 text-slate-500"} border-none font-bold text-[10px] uppercase tracking-wider`}>
        {status}
      </Badge>
    );
  };

  const getPaymentBadge = (status?: string) => {
    const s = status || "belum bayar";
    const map: Record<string, string> = {
      lunas: "bg-emerald-100 text-emerald-700",
      "menunggu verifikasi": "bg-amber-100 text-amber-700",
      "belum bayar": "bg-slate-100 text-slate-500",
    };
    return (
      <Badge className={`${map[s] || "bg-slate-100 text-slate-500"} border-none font-bold text-[10px] uppercase tracking-wider`}>
        {s}
      </Badge>
    );
  };

  const filteredOrders = orders.filter(
    (o) =>
      o.kode_order?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.user?.nama?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.mitra?.nama_laundry?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.layanan?.nama_layanan?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pb-6 border-b border-slate-100">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight leading-none italic uppercase">
            Super Admin <span className="text-blue-600">Console</span>
          </h1>
          <p className="text-slate-400 font-medium italic mt-2">
            Pengawasan platform global, verifikasi mitra & pembayaran, serta intervensi kendala pesanan.
          </p>
        </div>
        <Button onClick={fetchAll} variant="outline" className="border-slate-200 h-11 px-5 rounded-xl font-bold" disabled={isLoading}>
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-2" />}
          {!isLoading && "Refresh"}
        </Button>
      </div>

      {/* Platform Entity Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Pengguna", value: stats.totalUsers, icon: Users, color: "bg-blue-600" },
          { label: "Total Mitra Laundry", value: stats.totalMerchants, icon: Store, color: "bg-teal-600" },
          { label: "Total Kurir", value: stats.totalKurirs, icon: Truck, color: "bg-indigo-600" },
          { label: "Total Pesanan", value: stats.totalOrders, icon: Package, color: "bg-slate-800" },
        ].map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4"
          >
            <div className={`p-3 rounded-xl ${stat.color}`}>
              <stat.icon className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{stat.label}</p>
              <p className="text-2xl font-black text-slate-900">{stat.value}</p>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Order Status Summary */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Menunggu", value: stats.pending, icon: Clock, color: "bg-orange-500" },
          { label: "Sedang Diproses", value: stats.active, icon: AlertCircle, color: "bg-indigo-500" },
          { label: "Selesai", value: stats.completed, icon: CheckCircle, color: "bg-emerald-500" },
        ].map((stat, i) => (
          <div key={i} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
            <div className={`p-2.5 rounded-xl ${stat.color}`}>
              <stat.icon className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{stat.label}</p>
              <p className="text-xl font-black text-slate-900">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Revenue Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: "Pendapatan Hari Ini", value: stats.revenue.harian, period: "Today" },
          { label: "Pendapatan Minggu Ini", value: stats.revenue.mingguan, period: "This Week" },
          { label: "Pendapatan Bulan Ini", value: stats.revenue.bulanan, period: "This Month" },
        ].map((rev, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 + i * 0.08 }}
            className="bg-slate-900 text-white p-6 rounded-2xl relative overflow-hidden"
          >
            <div className="absolute -top-8 -right-8 w-32 h-32 bg-blue-600 rounded-full blur-3xl opacity-20" />
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-3">
                <DollarSign className="w-4 h-4 text-blue-400" />
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{rev.label}</span>
              </div>
              <p className="text-2xl font-black text-white">{formatRp(rev.value)}</p>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-1">{rev.period}</p>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "orders", label: `Pantau Pesanan (${orders.length})` },
          { key: "merchants", label: `Kelola Mitra (${merchants.length})` },
          { key: "users", label: `Kelola User (${users.length})` },
          { key: "kurirs", label: `Kelola Kurir (${kurirs.length})` },
          { key: "finance", label: `Keuangan & Payout (${financeData?.payouts?.length ?? 0})` },
        ].map((tab) => (
          <Button
            key={tab.key}
            variant={activeTab === tab.key ? "default" : "outline"}
            onClick={() => setActiveTab(tab.key as any)}
            className={
              activeTab === tab.key
                ? "bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold"
                : "border-slate-200 rounded-xl font-bold text-slate-600"
            }
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* Tab: Orders */}
      {activeTab === "orders" && (
        <Card className="border-slate-100 shadow-xl rounded-[32px] overflow-hidden bg-white">
          <CardHeader className="p-8 bg-slate-50 border-b border-slate-100">
            <div className="flex flex-col md:flex-row justify-between items-center gap-6">
              <div className="space-y-1">
                <CardTitle className="text-xl font-black text-slate-900 tracking-tight uppercase italic">
                  Monitoring Pesanan Global
                </CardTitle>
                <CardDescription className="font-medium italic">
                  Proses operasional laundry dikelola oleh masing-masing Mitra. Super Admin dapat memverifikasi pembayaran & melakukan intervensi pembatalan jika ada kendala.
                </CardDescription>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <Input
                  placeholder="Cari kode, pelanggan, atau mitra..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 h-10 rounded-xl bg-white border-slate-200"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/50">
                <TableRow className="border-slate-100">
                  <TableHead className="w-[130px] font-black uppercase tracking-widest text-[10px] text-slate-400 px-6">Kode Order</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Pelanggan</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Mitra & Layanan</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Tanggal</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Status</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Pembayaran</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Total</TableHead>
                  <TableHead className="text-right font-black uppercase tracking-widest text-[10px] text-slate-400 px-6">Intervensi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-20">
                      <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
                    </TableCell>
                  </TableRow>
                ) : filteredOrders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-20 text-slate-400 font-medium italic">
                      {searchQuery ? "Tidak ada hasil pencarian." : "Belum ada pesanan masuk."}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredOrders.map((order) => {
                    const isFinal = ["selesai", "selesai diterima", "dibatalkan", "ditolak merchant"].includes(order.status_order);
                    const needsPaymentVerify = order.pembayaran?.status_pembayaran === "menunggu verifikasi";

                    return (
                      <TableRow key={order.id_order} className="border-slate-50 hover:bg-slate-50/50 transition-colors">
                        <TableCell className="px-6 font-mono text-xs font-bold text-slate-500">
                          #{order.kode_order}
                        </TableCell>
                        <TableCell>
                          <p className="font-bold text-slate-900 text-sm">{order.user?.nama || "—"}</p>
                          <p className="text-[10px] text-slate-400 font-medium">{order.user?.no_telp || "—"}</p>
                        </TableCell>
                        <TableCell>
                          <p className="font-bold text-slate-800 text-xs">{order.mitra?.nama_laundry || "—"}</p>
                          <p className="text-[11px] text-slate-500">{order.layanan?.nama_layanan || "—"}</p>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500 font-medium">
                          {order.tanggal_pickup
                            ? format(new Date(order.tanggal_pickup), "dd MMM yyyy", { locale: id })
                            : "—"}
                        </TableCell>
                        <TableCell>{getStatusBadge(order.status_order)}</TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            {getPaymentBadge(order.pembayaran?.status_pembayaran)}
                            <p className="text-[10px] text-slate-400">{order.pembayaran?.metode_pembayaran || order.metode_pembayaran}</p>
                          </div>
                        </TableCell>
                        <TableCell className="font-black text-blue-600">{formatRp(order.total_bayar)}</TableCell>
                        <TableCell className="text-right px-6">
                          <div className="flex justify-end gap-2">
                            {needsPaymentVerify && (
                              <Button
                                size="sm"
                                onClick={() => verifyPayment(order.id_order, order.kode_order)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs"
                              >
                                <CreditCard className="w-3.5 h-3.5 mr-1" />
                                Verifikasi Lunas
                              </Button>
                            )}
                            {!isFinal ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => cancelOrderIntervention(order.id_order, order.kode_order)}
                                className="border-rose-200 text-rose-600 hover:bg-rose-50 font-bold rounded-lg text-xs"
                              >
                                <ShieldAlert className="w-3.5 h-3.5 mr-1" />
                                Batalkan
                              </Button>
                            ) : (
                              !needsPaymentVerify && <span className="text-xs font-bold text-slate-400">—</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Tab: Merchants */}
      {activeTab === "merchants" && (
        <Card className="border-slate-100 shadow-xl rounded-[32px] overflow-hidden bg-white">
          <CardHeader className="p-8 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-xl font-black text-slate-900 tracking-tight uppercase italic">
              Kelola & Verifikasi Mitra Laundry
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-6">Nama Laundry</TableHead>
                  <TableHead>Alamat</TableHead>
                  <TableHead>Verifikasi</TableHead>
                  <TableHead>Operasional</TableHead>
                  <TableHead className="text-right px-6">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {merchants.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="px-6 font-bold text-slate-900">{m.nama_laundry}</TableCell>
                    <TableCell className="text-xs text-slate-500">{m.alamat}</TableCell>
                    <TableCell>
                      <Badge className={m.status_verifikasi ? "bg-emerald-100 text-emerald-700 border-none" : "bg-amber-100 text-amber-700 border-none"}>
                        {m.status_verifikasi ? "TERVERIFIKASI" : "MENUNGGU"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={m.status_aktif ? "bg-blue-100 text-blue-700 border-none" : "bg-slate-100 text-slate-500 border-none"}>
                        {m.status_aktif ? "BUKA" : "TUTUP"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right px-6 space-x-2">
                      <Button size="sm" variant="outline" onClick={() => toggleMerchantVerify(m.id, m.status_verifikasi)} className="text-xs font-bold">
                        <BadgeCheck className="w-3.5 h-3.5 mr-1" />
                        {m.status_verifikasi ? "Cabut Verifikasi" : "Verifikasi"}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => toggleMerchantActive(m.id, m.status_aktif)} className="text-xs font-bold">
                        {m.status_aktif ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Tab: Users / Kurirs */}
      {(activeTab === "users" || activeTab === "kurirs") && (
        <Card className="border-slate-100 shadow-xl rounded-[32px] overflow-hidden bg-white">
          <CardHeader className="p-8 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-xl font-black text-slate-900 tracking-tight uppercase italic">
              {activeTab === "users" ? "Manajemen Pengguna" : "Manajemen Kurir"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-6">Nama</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>No. Telp</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right px-6">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(activeTab === "users" ? users : kurirs).map((u) => (
                  <TableRow key={u.id_user}>
                    <TableCell className="px-6 font-bold text-slate-900">{u.nama}</TableCell>
                    <TableCell className="text-xs text-slate-500">{u.email}</TableCell>
                    <TableCell className="text-xs text-slate-500">{u.no_telp || "—"}</TableCell>
                    <TableCell>
                      <Badge className={u.status_aktif !== false ? "bg-emerald-100 text-emerald-700 border-none" : "bg-rose-100 text-rose-700 border-none"}>
                        {u.status_aktif !== false ? "AKTIF" : "NONAKTIF"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right px-6">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleUserActive(u.id_user, u.status_aktif !== false, activeTab)}
                        className="text-xs font-bold"
                      >
                        {u.status_aktif !== false ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Tab: Finance & Payouts */}
      {activeTab === "finance" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Komisi Platform Terkumpul</p>
              <p className="text-2xl font-black text-blue-600 mt-1">{formatRp(financeData?.platform?.totalKomisi ?? 0)}</p>
              <p className="text-xs text-slate-400 mt-1">
                Tarif: {financeData?.commission_config?.platformCommissionPercent ?? 10}% laundry · Kurir {financeData?.commission_config?.courierCommissionPercent ?? 80}% ongkir
              </p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Saldo Platform Tersedia</p>
              <p className="text-2xl font-black text-emerald-600 mt-1">{formatRp(financeData?.platform?.saldoTersedia ?? 0)}</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pengajuan Payout Pending</p>
              <p className="text-2xl font-black text-amber-600 mt-1">
                {(financeData?.payouts || []).filter((p: any) => p.status === "PENDING").length}
              </p>
            </div>
          </div>

          <Card className="border-slate-100 shadow-xl rounded-[32px] overflow-hidden bg-white">
            <CardHeader className="p-8 bg-slate-50 border-b border-slate-100">
              <CardTitle className="text-xl font-black text-slate-900 tracking-tight uppercase italic">
                Daftar Pengajuan Pencairan Dana (Payout)
              </CardTitle>
              <CardDescription>
                Pencairan manual dikonfirmasi Super Admin secara atomik dengan referensi transfer.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-6">ID</TableHead>
                    <TableHead>Pemilik</TableHead>
                    <TableHead>Rekening</TableHead>
                    <TableHead>Nominal</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right px-6">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(financeData?.payouts || []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-12 text-slate-400 italic">
                        Belum ada pengajuan pencairan dana.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (financeData?.payouts || []).map((p: any) => (
                      <TableRow key={p.id_payout}>
                        <TableCell className="px-6 font-mono text-xs font-bold">#{p.id_payout}</TableCell>
                        <TableCell className="font-bold text-xs">
                          {p.owner_type} #{p.owner_id}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {p.bank_name} · {p.account_number} ({p.account_holder})
                        </TableCell>
                        <TableCell className="font-black text-blue-600">{formatRp(p.jumlah)}</TableCell>
                        <TableCell>
                          <Badge
                            className={
                              p.status === "APPROVED"
                                ? "bg-emerald-100 text-emerald-700 border-none"
                                : p.status === "REJECTED"
                                  ? "bg-rose-100 text-rose-700 border-none"
                                  : "bg-amber-100 text-amber-700 border-none"
                            }
                          >
                            {p.status}
                          </Badge>
                          {p.transfer_reference && (
                            <p className="text-[10px] text-slate-400 mt-1">Ref: {p.transfer_reference}</p>
                          )}
                        </TableCell>
                        <TableCell className="text-right px-6 space-x-2">
                          {p.status === "PENDING" ? (
                            <>
                              <Button
                                size="sm"
                                onClick={() => handleApprovePayout(p.id_payout)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                              >
                                Setujui
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleRejectPayout(p.id_payout)}
                                className="border-rose-200 text-rose-600 text-xs font-bold"
                              >
                                Tolak
                              </Button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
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

      {/* Revenue Summary footer */}
      <div className="flex items-center justify-between p-4 bg-white border border-slate-100 rounded-2xl shadow-sm">
        <div className="flex items-center gap-2 text-slate-500">
          <TrendingUp className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-medium">
            Total pendapatan platform kumulatif dari {stats.completed} order selesai
          </span>
        </div>
        <p className="text-lg font-black text-blue-600">{formatRp(stats.platformRevenue)}</p>
      </div>
    </div>
  );
}
