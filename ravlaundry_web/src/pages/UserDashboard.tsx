import { useState, useEffect, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Package,
  MapPin,
  Clock,
  Plus,
  ChevronRight,
  CheckCircle2,
  History,
  Star,
  WashingMachine,
  Navigation,
  Loader2,
  Tag,
  Copy,
} from "lucide-react";
import api from "@/lib/api";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";

function formatRp(amount: number): string {
  return `Rp ${Number(amount).toLocaleString("id-ID")}`;
}

const STATUS_COLOR: Record<string, string> = {
  "menunggu konfirmasi merchant": "bg-amber-100 text-amber-700",
  "menunggu pickup": "bg-orange-100 text-orange-600",
  "dijemput kurir": "bg-blue-100 text-blue-600",
  "diterima laundry": "bg-cyan-100 text-cyan-700",
  "sedang dicuci": "bg-indigo-100 text-indigo-600",
  "sedang dikeringkan": "bg-violet-100 text-violet-700",
  "sedang disetrika": "bg-purple-100 text-purple-600",
  "siap dikirim": "bg-teal-100 text-teal-700",
  "dalam pengantaran": "bg-sky-100 text-sky-600",
  selesai: "bg-emerald-100 text-emerald-600",
  diantar: "bg-sky-100 text-sky-600",
  "selesai diterima": "bg-slate-100 text-slate-500",
  "ditolak merchant": "bg-red-100 text-red-600",
};

function formatPromoDesc(p: any): string {
  if (!p) return "Potongan spesial untuk order Anda berikutnya.";
  if (p.tipe_diskon === "nominal") {
    return `Potongan langsung Rp ${Number(p.diskon).toLocaleString("id-ID")} untuk semua layanan.`;
  }
  if (p.tipe_diskon === "ongkir") {
    return `Potongan ongkir Rp ${Number(p.diskon).toLocaleString("id-ID")} (${p.kategori_jarak || "semua jarak"}).`;
  }
  const maxText = p.max_diskon ? ` (maks. Rp ${Number(p.max_diskon).toLocaleString("id-ID")})` : "";
  const extra = p.khusus_pengguna_baru ? " khusus pelanggan baru" : "";
  return `Diskon ${p.diskon}%${maxText}${extra}.`;
}

export default function UserDashboard() {
  const [orders, setOrders] = useState<any[]>([]);
  const [promos, setPromos] = useState<any[]>([]);
  const [promoIndex, setPromoIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [reviewOrder, setReviewOrder] = useState<any>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const user = JSON.parse(localStorage.getItem("user") || "null");
  const navigate = useNavigate();

  useEffect(() => {
    if (!localStorage.getItem("token")) {
      navigate("/login");
      return;
    }
    fetchOrders();
    fetchPromos();
  }, []);

  const fetchOrders = async () => {
    try {
      const response = await api.get("/orders");
      setOrders(response.data);
    } catch (error) {
      console.error("Failed to fetch orders", error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPromos = async () => {
    try {
      const response = await api.get("/promos");
      if (Array.isArray(response.data)) {
        setPromos(response.data);
      }
    } catch (error) {
      console.error("Failed to fetch promos", error);
    }
  };

  const activePromo = promos[promoIndex] || {
    kode_promo: "CUCIHEMAT10",
    tipe_diskon: "nominal",
    diskon: 10000,
  };

  const handleClaimPromo = (kode: string) => {
    navigator.clipboard?.writeText(kode);
    localStorage.setItem("claimed_promo", kode);
    toast.success(`Promo ${kode} berhasil diklaim! Otomatis dipasang saat buat order.`);
    navigate(`/order?promo=${encodeURIComponent(kode)}`);
  };

  const terminalStatuses = ["selesai diterima", "dibatalkan", "ditolak merchant"];
  const activeOrders = orders.filter((o) => !terminalStatuses.includes(o.status_order));
  const historyOrders = orders.filter((o) => terminalStatuses.includes(o.status_order));
  const totalSpent = historyOrders
    .filter((o) => o.status_order === "selesai diterima")
    .reduce((acc, o) => acc + Number(o.total_bayar), 0);

  const handleCancelOrder = async (order: any) => {
    if (!window.confirm(`Batalkan pesanan #${order.kode_order}?`)) return;
    try {
      await api.patch(`/orders/${order.id_order}/status`, {
        status_order: "dibatalkan",
        keterangan: "Pesanan dibatalkan oleh pelanggan sebelum penjemputan.",
      });
      toast.success(`Pesanan #${order.kode_order} berhasil dibatalkan.`);
      fetchOrders();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal membatalkan pesanan");
    }
  };

  const handleReorder = async (order: any) => {
    try {
      const res = await api.post(`/orders/${order.id_order}/reorder`);
      const newOrder = res.data;
      fetchOrders();
      if (newOrder?.metode_pembayaran && newOrder.metode_pembayaran !== "BAYAR DI TEMPAT") {
        toast.info(`Pesanan ulang #${newOrder.kode_order} dibuat. Membuka halaman pembayaran...`);
        try {
          const snapRes = await api.post(`/orders/${newOrder.id_order}/midtrans/snap`);
          if (snapRes.data?.redirect_url) {
            window.open(snapRes.data.redirect_url, "_blank", "noopener,noreferrer");
            return;
          }
        } catch {
          // fallback to tracking page
        }
        navigate(`/tracking/${newOrder.kode_order}`);
      } else {
        toast.success(`Pesanan ulang #${newOrder?.kode_order} berhasil dibuat!`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal membuat pesanan ulang");
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewOrder) return;
    try {
      setSubmittingReview(true);
      await api.post(`/orders/${reviewOrder.id_order}/review`, {
        rating: reviewRating,
        komentar: reviewComment,
      });
      toast.success(`Terima kasih! Ulasan ${reviewRating}★ untuk #${reviewOrder.kode_order} berhasil dikirim.`);
      setReviewOrder(null);
      setReviewRating(5);
      setReviewComment("");
      fetchOrders();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal mengirim ulasan");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handlePayMidtrans = async (order: any) => {
    try {
      const res = await api.post(`/orders/${order.id_order}/midtrans/snap`);
      const redirectUrl = res.data?.redirect_url;
      if (redirectUrl) {
        window.open(redirectUrl, "_blank", "noopener,noreferrer");
        toast.success("Halaman Midtrans Snap dibuka. Setelah bayar, klik Cek Status.");
        fetchOrders();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal membuat transaksi Midtrans");
    }
  };

  const handleCheckPaymentStatus = async (order: any) => {
    try {
      const res = await api.get(`/orders/${order.id_order}/payment/status?sync=true`);
      const st = res.data?.pembayaran?.status_pembayaran || "belum bayar";
      toast.info(`Status pembayaran #${order.kode_order}: ${String(st).toUpperCase()}`);
      fetchOrders();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Gagal mengecek status pembayaran");
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Welcome Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-200">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Halo, {user?.nama}! 👋
          </h1>
          <p className="text-sm text-slate-500 font-medium">Pakaian bersih Anda sedang kami proses.</p>
        </div>
        <Link to="/order">
          <Button className="bg-blue-600 hover:bg-blue-700 h-10 px-5 font-bold shadow-lg shadow-blue-100 rounded-xl">
            <Plus className="mr-2 w-4 h-4" /> Pesanan Baru
          </Button>
        </Link>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Order Aktif", value: activeOrders.length, icon: Package, color: "text-blue-600" },
          { label: "Selesai", value: historyOrders.length, icon: CheckCircle2, color: "text-emerald-600" },
          { label: "Total Pengeluaran", value: formatRp(totalSpent), icon: Star, color: "text-purple-600" },
          { label: "Poin Reward", value: `${historyOrders.length * 50} pts`, icon: Star, color: "text-amber-500" },
        ].map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.07 }}
            className="p-5 rounded-2xl border border-slate-100 bg-white flex flex-col gap-2 shadow-sm"
          >
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{stat.label}</span>
            <span className={`text-xl font-black ${stat.color}`}>{stat.value}</span>
          </motion.div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => navigate("/order")}
          className="w-full p-4 rounded-2xl flex flex-col items-center gap-2 font-bold text-sm transition-all shadow-sm bg-blue-600 text-white hover:bg-blue-700"
        >
          <Plus className="w-5 h-5" />
          Buat Order
        </button>
        <button
          type="button"
          onClick={() => navigate("/laundry-terdekat")}
          className="w-full p-4 rounded-2xl flex flex-col items-center gap-2 font-bold text-sm transition-all shadow-sm bg-slate-900 text-white hover:bg-slate-800"
        >
          <Navigation className="w-5 h-5" />
          Laundry Terdekat
        </button>
        <button
          type="button"
          onClick={() => {
            if (activeOrders.length > 0) {
              navigate(`/tracking/${activeOrders[0].kode_order}`);
            } else {
              document.getElementById("orders")?.scrollIntoView({ behavior: "smooth" });
              toast.info("Belum ada order aktif untuk dilacak.");
            }
          }}
          className="w-full p-4 rounded-2xl flex flex-col items-center gap-2 font-bold text-sm transition-all shadow-sm bg-white border border-slate-200 text-slate-700 hover:border-blue-300"
        >
          <MapPin className="w-5 h-5" />
          Lacak Pesanan
        </button>
        <button
          type="button"
          onClick={() => {
            setShowHistory(true);
            setTimeout(() => document.getElementById("history")?.scrollIntoView({ behavior: "smooth" }), 50);
          }}
          className="w-full p-4 rounded-2xl flex flex-col items-center gap-2 font-bold text-sm transition-all shadow-sm bg-white border border-slate-200 text-slate-700 hover:border-blue-300"
        >
          <History className="w-5 h-5" />
          Riwayat
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Active Orders */}
        <div className="lg:col-span-2 space-y-6" id="orders">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-slate-900 flex items-center">
              <Clock className="mr-2 w-5 h-5 text-blue-600" /> Order Berjalan
            </h2>
            <Badge variant="secondary" className="bg-blue-50 text-blue-700 border-none font-bold">
              {activeOrders.length} Aktif
            </Badge>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
          ) : activeOrders.length > 0 ? (
            <div className="space-y-4">
              {activeOrders.map((order) => (
                <motion.div
                  key={order.id_order}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm hover:border-blue-200 transition-all group"
                >
                  <div className="flex flex-col md:flex-row justify-between gap-4">
                    <div className="flex items-start space-x-4">
                      <div className={`p-3 rounded-2xl ${STATUS_COLOR[order.status_order] || "bg-slate-100 text-slate-400"}`}>
                        <Package className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2 flex-wrap gap-1">
                          <span className="text-xs font-bold text-slate-400 font-mono">#{order.kode_order}</span>
                          <Badge className={`${STATUS_COLOR[order.status_order]} border-none font-bold uppercase text-[10px]`}>
                            {order.status_order}
                          </Badge>
                        </div>
                        <h3 className="text-lg font-black text-slate-900">{order.layanan?.nama_layanan}</h3>
                        <div className="flex items-center gap-3 text-sm text-slate-500 font-medium flex-wrap">
                          <span className="flex items-center">
                            <MapPin className="mr-1 w-3 h-3" />
                            {order.alamat_pickup?.substring(0, 25)}...
                          </span>
                          <span className="flex items-center">
                            <Clock className="mr-1 w-3 h-3" />
                            {format(new Date(order.tanggal_pickup), "dd MMM yyyy", { locale: id })}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-row md:flex-col justify-between items-end gap-2">
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-400 capitalize">Total Bayar</p>
                        <p className="text-xl font-black text-blue-600">{formatRp(order.total_bayar)}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap justify-end">
                        {order.metode_pembayaran !== "BAYAR DI TEMPAT" && order.pembayaran?.status_pembayaran !== "lunas" && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handlePayMidtrans(order)}
                              className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl"
                            >
                              Bayar Sekarang
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCheckPaymentStatus(order)}
                              className="border-slate-200 text-slate-600 font-bold text-xs rounded-xl"
                            >
                              Cek Status
                            </Button>
                          </>
                        )}
                        {["menunggu konfirmasi merchant", "menunggu pickup"].includes(order.status_order) && order.id_kurir == null && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleCancelOrder(order)}
                            className="border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-xs"
                          >
                            Batalkan
                          </Button>
                        )}
                        <Link to={`/tracking/${order.kode_order}`}>
                          <Button variant="ghost" size="sm" className="text-blue-600 font-bold hover:bg-blue-50 group-hover:px-4 transition-all">
                            Track <ChevronRight className="ml-1 w-4 h-4" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="text-center py-20 bg-white rounded-[40px] border border-dashed border-slate-200">
              <div className="mx-auto w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                <WashingMachine className="w-10 h-10 text-slate-200" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">Belum ada order aktif</h3>
              <p className="text-slate-500 max-w-xs mx-auto mt-2 text-sm">Cucian menumpuk? Yuk buat order laundry sekarang!</p>
              <Link to="/order" className="mt-6 block">
                <Button variant="outline" className="border-blue-200 text-blue-600 font-bold hover:bg-blue-50">
                  Order Sekarang
                </Button>
              </Link>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Promo Card */}
          <div className="bg-slate-900 rounded-[32px] p-8 text-white relative overflow-hidden group">
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-blue-600 rounded-full blur-3xl opacity-30 group-hover:scale-150 transition-transform duration-700" />
            <div className="relative z-10 space-y-5">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/10 rounded-full text-xs font-bold uppercase tracking-widest text-blue-400">
                  <Tag className="w-3 h-3" /> Promo Spesial
                </div>
                {promos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPromoIndex((i) => (i + 1) % promos.length)}
                    className="text-xs font-bold text-slate-300 hover:text-white underline cursor-pointer"
                  >
                    Ganti ({promoIndex + 1}/{promos.length})
                  </button>
                )}
              </div>
              <h3 className="text-xl font-black tracking-tight leading-tight">
                {activePromo.tipe_diskon === "nominal"
                  ? `Hemat Rp ${Number(activePromo.diskon).toLocaleString("id-ID")} Langsung!`
                  : activePromo.tipe_diskon === "ongkir"
                  ? `Potongan Ongkir Rp ${Number(activePromo.diskon).toLocaleString("id-ID")}!`
                  : `Diskon ${activePromo.diskon}% Untuk Order Anda!`}
              </h3>
              <p className="text-slate-400 text-xs leading-relaxed font-medium">
                Gunakan kode{" "}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(activePromo.kode_promo);
                    toast.success(`Kode ${activePromo.kode_promo} disalin!`);
                  }}
                  className="inline-flex items-center gap-1 text-white font-mono font-bold bg-white/10 hover:bg-white/20 px-2 py-0.5 rounded transition-colors cursor-pointer"
                >
                  {activePromo.kode_promo}
                  <Copy className="w-3 h-3" />
                </button>{" "}
                — {formatPromoDesc(activePromo)}
              </p>
              <Button
                type="button"
                onClick={() => handleClaimPromo(activePromo.kode_promo)}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-5"
              >
                Klaim & Pakai Promo
              </Button>
            </div>
          </div>

          {/* Laundry Terdekat shortcut */}
          <Link to="/laundry-terdekat">
            <div className="bg-white border border-slate-100 rounded-3xl p-6 flex items-center gap-4 hover:border-blue-200 hover:shadow-md transition-all group cursor-pointer shadow-sm">
              <div className="p-3 bg-blue-50 rounded-2xl group-hover:bg-blue-600 transition-colors">
                <Navigation className="w-6 h-6 text-blue-600 group-hover:text-white transition-colors" />
              </div>
              <div className="flex-1">
                <p className="font-black text-slate-900">Laundry Terdekat</p>
                <p className="text-xs text-slate-500 font-medium">Temukan mitra laundry di sekitar Anda</p>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-blue-600 transition-colors" />
            </div>
          </Link>
        </div>
      </div>

      {/* Transaction History */}
      <div id="history" className="space-y-4 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-slate-900 flex items-center">
            <History className="mr-2 w-5 h-5 text-slate-400" /> Riwayat Transaksi
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowHistory((v) => !v)}
            className="text-blue-600 font-bold"
          >
            {showHistory ? "Sembunyikan" : `Tampilkan (${historyOrders.length})`}
          </Button>
        </div>

        {showHistory && (
          historyOrders.length === 0 ? (
            <p className="text-slate-400 text-sm font-medium py-6 text-center">Belum ada riwayat transaksi.</p>
          ) : (
            <div className="space-y-3">
              {historyOrders.map((order) => (
                <motion.div
                  key={order.id_order}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="bg-white p-5 rounded-2xl border border-slate-100 flex justify-between items-center shadow-sm"
                >
                  <div className="flex items-center gap-4">
                    <div className="p-2 bg-emerald-50 rounded-xl">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{order.layanan?.nama_layanan}</p>
                      <p className="text-xs text-slate-400 font-medium">
                        #{order.kode_order} · {format(new Date(order.created_at), "dd MMM yyyy", { locale: id })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-3">
                    <div>
                      <p className="font-black text-slate-900">{formatRp(order.total_bayar)}</p>
                      <Badge className="bg-slate-100 text-slate-700 border-none font-bold text-[10px] uppercase">
                        {order.status_order}
                      </Badge>
                    </div>
                    {order.status_order === "selesai diterima" &&
                      (order.has_review ? (
                        <Badge className="bg-amber-50 text-amber-700 border border-amber-200 font-bold text-xs gap-1">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> Diulas ({order.review_rating || 5}★)
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewOrder(order);
                            setReviewRating(5);
                            setReviewComment("");
                          }}
                          className="border-amber-300 text-amber-600 hover:bg-amber-50 font-bold text-xs rounded-xl gap-1"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> Beri Ulasan
                        </Button>
                      ))}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleReorder(order)}
                      className="border-blue-200 text-blue-600 hover:bg-blue-50 font-bold text-xs rounded-xl"
                    >
                      Pesan Ulang
                    </Button>
                  </div>
                </motion.div>
              ))}
            </div>
          )
        )}
      </div>

      {/* Review Modal */}
      {reviewOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">
                Beri Ulasan #{reviewOrder.kode_order}
              </h3>
              <button
                type="button"
                onClick={() => setReviewOrder(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-600 mb-2">Pilih Rating Bintang</p>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-2 rounded-xl hover:bg-amber-50 cursor-pointer"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          star <= reviewRating ? "fill-amber-400 text-amber-400" : "text-slate-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">Komentar Ulasan (Opsional)</label>
                <textarea
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Bagikan pengalaman laundry Anda..."
                  className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setReviewOrder(null)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={submittingReview}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
                >
                  {submittingReview ? "Mengirim..." : "Kirim Ulasan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
