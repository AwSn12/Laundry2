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
  MoreVertical,
  CheckCircle,
  Clock,
  RotateCcw,
  Search,
  DollarSign,
  AlertCircle,
  Loader2,
} from "lucide-react";
import api from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { id } from "date-fns/locale";

interface Stats {
  totalOrders: number;
  pending: number;
  active: number;
  completed: number;
  revenue: { harian: number; mingguan: number; bulanan: number };
}

function formatRp(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

export default function AdminDashboard() {
  const [orders, setOrders] = useState<any[]>([]);
  const [stats, setStats] = useState<Stats>({
    totalOrders: 0,
    pending: 0,
    active: 0,
    completed: 0,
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
      const [ordersRes, statsRes] = await Promise.all([
        api.get("/orders"),
        api.get("/admin/stats"),
      ]);
      setOrders(ordersRes.data);
      setStats(statsRes.data);
    } catch (error) {
      toast.error("Gagal mengambil data dashboard");
    } finally {
      setIsLoading(false);
    }
  };

  const updateStatus = async (id: number, status: string, keterangan: string) => {
    try {
      await api.patch(`/orders/${id}/status`, { status_order: status, keterangan });
      toast.success("Status pesanan berhasil diperbarui!");
      fetchAll();
    } catch (error) {
      toast.error("Gagal memperbarui status");
    }
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      "menunggu pickup": "bg-orange-100 text-orange-700",
      "dijemput kurir": "bg-blue-100 text-blue-700",
      "sedang dicuci": "bg-indigo-100 text-indigo-700",
      "sedang disetrika": "bg-purple-100 text-purple-700",
      selesai: "bg-emerald-100 text-emerald-700",
      diantar: "bg-sky-100 text-sky-700",
      "selesai diterima": "bg-slate-100 text-slate-500",
    };
    return (
      <Badge className={`${map[status] || "bg-slate-100 text-slate-500"} border-none font-bold text-[10px] uppercase tracking-wider`}>
        {status}
      </Badge>
    );
  };

  const filteredOrders = orders.filter(
    (o) =>
      o.kode_order?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.user?.nama?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.layanan?.nama_layanan?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pb-6 border-b border-slate-100">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight leading-none italic uppercase">
            Admin <span className="text-blue-600">Console</span>
          </h1>
          <p className="text-slate-400 font-medium italic mt-2">
            Kelola semua operasional laundry dalam satu dasbor terpusat.
          </p>
        </div>
        <Button onClick={fetchAll} variant="outline" className="border-slate-200 h-11 px-5 rounded-xl font-bold" disabled={isLoading}>
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-2" />}
          {!isLoading && "Refresh"}
        </Button>
      </div>

      {/* Order Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Order", value: stats.totalOrders, icon: Package, color: "bg-blue-600" },
          { label: "Pending Pickup", value: stats.pending, icon: Clock, color: "bg-orange-500" },
          { label: "Sedang Diproses", value: stats.active, icon: AlertCircle, color: "bg-indigo-500" },
          { label: "Selesai", value: stats.completed, icon: CheckCircle, color: "bg-emerald-500" },
        ].map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08 }}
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
            transition={{ delay: 0.3 + i * 0.1 }}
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

      {/* Orders Table */}
      <Card className="border-slate-100 shadow-xl rounded-[32px] overflow-hidden bg-white">
        <CardHeader className="p-8 bg-slate-50 border-b border-slate-100">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="space-y-1">
              <CardTitle className="text-xl font-black text-slate-900 tracking-tight uppercase italic">
                Manajemen Pesanan
              </CardTitle>
              <CardDescription className="font-medium italic">
                Total {orders.length} pesanan — {filteredOrders.length} ditampilkan
              </CardDescription>
            </div>
            <div className="relative w-full md:w-72">
              <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Cari kode, nama, atau layanan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-10 rounded-xl bg-white border-slate-200"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50/50">
              <TableRow className="border-slate-100">
                <TableHead className="w-[140px] font-black uppercase tracking-widest text-[10px] text-slate-400 px-6">Kode Order</TableHead>
                <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Pelanggan</TableHead>
                <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Layanan</TableHead>
                <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Tanggal</TableHead>
                <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Status</TableHead>
                <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400">Total</TableHead>
                <TableHead className="text-right font-black uppercase tracking-widest text-[10px] text-slate-400 px-6">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-20">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
                  </TableCell>
                </TableRow>
              ) : filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-20 text-slate-400 font-medium italic">
                    {searchQuery ? "Tidak ada hasil pencarian." : "Belum ada pesanan masuk."}
                  </TableCell>
                </TableRow>
              ) : (
                filteredOrders.map((order) => (
                  <TableRow key={order.id_order} className="border-slate-50 hover:bg-slate-50/50 transition-colors group">
                    <TableCell className="px-6 font-mono text-xs font-bold text-slate-400">
                      #{order.kode_order}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                          <span className="text-xs font-black text-blue-600">
                            {order.user?.nama?.substring(0, 2)?.toUpperCase() || "?"}
                          </span>
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 text-sm">{order.user?.nama || "—"}</p>
                          <p className="text-[10px] text-slate-400 font-medium">{order.user?.no_telp || "—"}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-bold text-slate-600 text-sm">{order.layanan?.nama_layanan || "—"}</TableCell>
                    <TableCell className="text-xs text-slate-500 font-medium">
                      {order.tanggal_pickup
                        ? format(new Date(order.tanggal_pickup), "dd MMM yyyy", { locale: id })
                        : "—"}
                    </TableCell>
                    <TableCell>{getStatusBadge(order.status_order)}</TableCell>
                    <TableCell className="font-black text-blue-600">{formatRp(order.total_bayar)}</TableCell>
                    <TableCell className="text-right px-6">
                      {order.status_order === "menunggu konfirmasi merchant" ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            onClick={() => updateStatus(order.id_order, "menunggu pickup", "Pesanan dikonfirmasi admin, menunggu penjemputan kurir.")}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs"
                          >
                            ✓ Konfirmasi
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateStatus(order.id_order, "ditolak merchant", "Pesanan ditolak admin.")}
                            className="border-red-200 text-red-600 hover:bg-red-50 font-bold rounded-lg text-xs"
                          >
                            Tolak
                          </Button>
                        </div>
                      ) : order.status_order === "menunggu pickup" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "dijemput kurir", "Kurir menjemput pakaian.")} className="bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-lg text-xs">
                          Tandai Dijemput
                        </Button>
                      ) : order.status_order === "dijemput kurir" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "diterima laundry", "Pakaian diterima di laundry.")} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg text-xs">
                          Diterima Laundry
                        </Button>
                      ) : order.status_order === "diterima laundry" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "sedang dicuci", "Pakaian sedang dicuci.")} className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs">
                          Mulai Cuci
                        </Button>
                      ) : order.status_order === "sedang dicuci" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "sedang dikeringkan", "Pakaian sedang dikeringkan.")} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs">
                          Mulai Keringkan
                        </Button>
                      ) : order.status_order === "sedang dikeringkan" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "sedang disetrika", "Pakaian sedang disetrika.")} className="bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg text-xs">
                          Mulai Setrika
                        </Button>
                      ) : order.status_order === "sedang disetrika" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "siap dikirim", "Laundry siap dikirim kurir.")} className="bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-lg text-xs">
                          Siap Dikirim
                        </Button>
                      ) : order.status_order === "siap dikirim" ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "dalam pengantaran", "Kurir sedang mengantar laundry.")} className="bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg text-xs">
                          Antarkan Laundry
                        </Button>
                      ) : ["dalam pengantaran", "diantar", "selesai"].includes(order.status_order) ? (
                        <Button size="sm" onClick={() => updateStatus(order.id_order, "selesai diterima", "Paket laundry telah diterima pelanggan.")} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs">
                          ✓ Selesai Diterima
                        </Button>
                      ) : (
                        <span className="text-xs font-bold text-slate-400">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Revenue Summary footer */}
      <div className="flex items-center justify-between p-4 bg-white border border-slate-100 rounded-2xl shadow-sm">
        <div className="flex items-center gap-2 text-slate-500">
          <TrendingUp className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-medium">
            Total pendapatan kumulatif dari {stats.completed} order selesai
          </span>
        </div>
        <p className="text-lg font-black text-blue-600">{formatRp(stats.revenue.bulanan)}</p>
      </div>
    </div>
  );
}
