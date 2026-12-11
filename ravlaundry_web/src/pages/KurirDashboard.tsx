import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Truck,
  MapPin,
  Package,
  ChevronRight,
  CheckCircle,
  Clock,
  Navigation,
  Phone,
  Camera,
  History,
  XCircle,
  Power,
  Loader2,
} from "lucide-react";
import api from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { motion } from "framer-motion";

export default function KurirDashboard() {
  const [orders, setOrders] = useState<any[]>([]);
  const [historyData, setHistoryData] = useState<{ summary: any; trips: any[] }>({ summary: {}, trips: [] });
  const [activeTab, setActiveTab] = useState<"tasks" | "history">("tasks");
  const [isOnline, setIsOnline] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const user = JSON.parse(localStorage.getItem("user") || "null");

  useEffect(() => {
    fetchAll();
  }, []);

  const fetchAll = async () => {
    try {
      setIsLoading(true);
      const [ordersRes, availRes, histRes] = await Promise.all([
        api.get("/orders"),
        api.get("/kurir/availability"),
        api.get("/kurir/history"),
      ]);
      const relevant = (ordersRes.data || []).filter((o: any) =>
        ["menunggu pickup", "dijemput kurir", "diterima laundry", "siap dikirim", "dalam pengantaran", "diantar"].includes(
          o.status_order
        )
      );
      setOrders(relevant);
      setIsOnline(Boolean(availRes.data?.courier_online));
      setHistoryData(histRes.data || { summary: {}, trips: [] });
    } catch {
      toast.error("Gagal mengambil data tugas kurir");
    } finally {
      setIsLoading(false);
    }
  };

  const toggleAvailability = async () => {
    try {
      setIsToggling(true);
      const next = !isOnline;
      const res = await api.patch("/kurir/availability", { courier_online: next });
      setIsOnline(Boolean(res.data?.courier_online));
      toast.success(next ? "Status Kurir: ONLINE" : "Status Kurir: OFFLINE");
    } catch {
      toast.error("Gagal mengubah status ketersediaan");
    } finally {
      setIsToggling(false);
    }
  };

  const claimOrder = async (id: number, kode: string) => {
    try {
      await api.post(`/kurir/orders/${id}/claim`);
      toast.success(`Tugas #${kode} berhasil diambil!`);
      fetchAll();
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Gagal mengambil tugas");
    }
  };

  const rejectOrder = async (id: number, kode: string) => {
    try {
      await api.post(`/kurir/orders/${id}/reject`, { alasan: "Ditolak kurir dari web dashboard" });
      toast.info(`Tugas #${kode} ditolak.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Gagal menolak tugas");
    }
  };

  const updateStatus = async (id: number, status: string, keterangan: string) => {
    try {
      await api.patch(`/orders/${id}/status`, { status_order: status, keterangan });
      toast.success("Status tugas berhasil diperbarui!");
      fetchAll();
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Gagal update tugas");
    }
  };

  const handleProofAndUpdate = (
    orderId: number,
    tipe: "pickup" | "delivery",
    nextStatus: string,
    baseKeterangan: string
  ) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";
    input.onchange = async (e: any) => {
      const file: File | undefined = e.target.files?.[0];
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) {
        toast.error("Ukuran foto maksimal 3 MB.");
        return;
      }
      setUploadingId(orderId);
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const uploaded = await api.post(`/orders/${orderId}/proof`, {
          tipe,
          image_base64: dataUrl,
          mime_type: file.type || "image/jpeg",
        });
        await updateStatus(orderId, nextStatus, `${baseKeterangan} [Bukti Foto: ${uploaded.data?.url || ""}]`);
      } catch (err: any) {
        toast.error(err?.response?.data?.error || "Upload foto bukti gagal. Status tidak diubah.");
      } finally {
        setUploadingId(null);
      }
    };
    input.click();
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="text-center md:text-left space-y-2">
          <h1 className="text-4xl font-black text-slate-900 italic tracking-tighter uppercase leading-none">
            Kurir <span className="text-blue-600 underline">Dashboard</span>
          </h1>
          <p className="text-slate-500 font-bold italic tracking-wide uppercase text-xs opacity-60">
            Drive. Pickup. Deliver. Repeat.
          </p>
        </div>
        <div className="bg-slate-900 text-white p-4 rounded-3xl flex items-center space-x-4 shadow-xl">
          <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs uppercase font-black text-slate-500 tracking-widest">Courier Mode</p>
            <p className="font-bold">{user?.nama}</p>
          </div>
          <Button
            size="sm"
            disabled={isToggling}
            onClick={toggleAvailability}
            className={
              isOnline
                ? "bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl"
                : "bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold rounded-xl"
            }
          >
            <Power className="w-3.5 h-3.5 mr-1" />
            {isOnline ? "ONLINE" : "OFFLINE"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm text-center">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Siap Jemput</p>
          <p className="text-3xl font-bold text-orange-600">
            {orders.filter((o) => o.status_order === "menunggu pickup").length}
          </p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm text-center">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Siap Antar</p>
          <p className="text-3xl font-bold text-blue-600">
            {orders.filter((o) => ["siap dikirim", "dalam pengantaran"].includes(o.status_order)).length}
          </p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm text-center">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Total Selesai</p>
          <p className="text-3xl font-bold text-emerald-600">{historyData.summary?.completedTrips ?? 0}</p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          variant={activeTab === "tasks" ? "default" : "outline"}
          onClick={() => setActiveTab("tasks")}
          className={activeTab === "tasks" ? "bg-blue-600 text-white rounded-xl font-bold" : "rounded-xl font-bold"}
        >
          <Navigation className="w-4 h-4 mr-2" /> Tugas Aktif ({orders.length})
        </Button>
        <Button
          variant={activeTab === "history" ? "default" : "outline"}
          onClick={() => setActiveTab("history")}
          className={activeTab === "history" ? "bg-blue-600 text-white rounded-xl font-bold" : "rounded-xl font-bold"}
        >
          <History className="w-4 h-4 mr-2" /> Riwayat Perjalanan ({historyData.trips?.length ?? 0})
        </Button>
      </div>

      {activeTab === "tasks" ? (
        <div className="space-y-6">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2].map((i) => (
                <div key={i} className="h-48 bg-slate-100 rounded-[32px] animate-pulse" />
              ))}
            </div>
          ) : orders.length > 0 ? (
            <div className="space-y-6">
              {orders.map((order) => {
                const isUnclaimed = order.id_kurir == null && ["menunggu pickup", "siap dikirim"].includes(order.status_order);
                const isBusy = uploadingId === order.id_order;

                return (
                  <motion.div
                    key={order.id_order}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white rounded-[32px] border border-slate-100 shadow-xl overflow-hidden"
                  >
                    <div className="p-8 space-y-6">
                      <div className="flex justify-between items-start">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge className="bg-slate-900 text-white border-none font-mono text-[10px] px-3">
                              ORD-#{order.kode_order}
                            </Badge>
                            <Badge className="bg-blue-50 text-blue-700 border-none text-[10px] uppercase font-bold">
                              {order.status_order}
                            </Badge>
                            {isUnclaimed && (
                              <Badge className="bg-amber-100 text-amber-700 border-none text-[10px] uppercase font-bold">
                                Belum Diklaim
                              </Badge>
                            )}
                          </div>
                          <h3 className="text-2xl font-black text-slate-900 tracking-tight leading-none uppercase italic">
                            {order.layanan?.nama_layanan}
                          </h3>
                          <div className="flex items-center text-blue-600 font-bold uppercase text-[10px] tracking-widest">
                            <Clock className="w-3 h-3 mr-1" /> {order.jam_pickup} WIB · {order.berat_kg} Kg
                            {order.tingkat_kekotoran ? ` · Kekotoran: ${order.tingkat_kekotoran}` : ""}
                          </div>
                        </div>
                        <div
                          className={`p-4 rounded-2xl ${
                            order.status_order.includes("pickup") ? "bg-orange-100 text-orange-600" : "bg-blue-100 text-blue-600"
                          }`}
                        >
                          {order.status_order.includes("pickup") ? <Package className="w-6 h-6" /> : <Truck className="w-6 h-6" />}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-slate-50">
                        <div className="space-y-2">
                          <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Alamat Tujuan</h4>
                          <div className="flex items-start space-x-3">
                            <MapPin className="w-5 h-5 text-red-500 shrink-0 mt-1" />
                            <p className="text-sm font-bold text-slate-600 leading-relaxed italic">
                              {order.status_order.includes("pickup") ? order.alamat_pickup : order.alamat_delivery}
                            </p>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Kontak Pelanggan</h4>
                          <div className="p-4 bg-slate-50 rounded-2xl flex items-center justify-between">
                            <div className="flex items-center space-x-3">
                              <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center border border-slate-100">
                                <Phone className="w-4 h-4 text-blue-600" />
                              </div>
                              <p className="font-bold text-slate-900">{order.user?.nama}</p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const rawPhone = order.user?.no_telp || "";
                                if (!rawPhone) {
                                  toast.error("Nomor telepon pelanggan tidak tersedia");
                                  return;
                                }
                                const phone = rawPhone.replace(/^0/, "62").replace(/\D/g, "");
                                const msg = encodeURIComponent(
                                  `Halo ${order.user?.nama || "Pelanggan"}, saya kurir RAVLaundry untuk pesanan #${order.kode_order}.`
                                );
                                window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
                              }}
                              className="rounded-xl border-slate-200"
                            >
                              Chat WA
                            </Button>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 flex flex-col sm:flex-row gap-3">
                        {isUnclaimed ? (
                          <>
                            <Button
                              onClick={() => claimOrder(order.id_order, order.kode_order)}
                              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-black h-12 rounded-2xl"
                            >
                              <CheckCircle className="mr-2 w-4 h-4" /> Ambil Tugas (Claim)
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => rejectOrder(order.id_order, order.kode_order)}
                              className="border-rose-200 text-rose-600 hover:bg-rose-50 font-bold h-12 rounded-2xl"
                            >
                              <XCircle className="mr-2 w-4 h-4" /> Tolak
                            </Button>
                          </>
                        ) : order.status_order === "menunggu pickup" ? (
                          <Button
                            disabled={isBusy}
                            onClick={() =>
                              handleProofAndUpdate(
                                order.id_order,
                                "pickup",
                                "dijemput kurir",
                                "Kurir sudah mengambil pakaian dengan bukti foto."
                              )
                            }
                            className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-black h-12 rounded-2xl"
                          >
                            {isBusy ? <Loader2 className="mr-2 w-4 h-4 animate-spin" /> : <Camera className="mr-2 w-4 h-4" />}
                            Upload Bukti & Konfirmasi Pickup
                          </Button>
                        ) : order.status_order === "dijemput kurir" ? (
                          <Button
                            onClick={() =>
                              updateStatus(order.id_order, "diterima laundry", "Pakaian telah diserahkan ke workshop laundry.")
                            }
                            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-black h-12 rounded-2xl"
                          >
                            Serahkan ke Laundry <ChevronRight className="ml-2 w-4 h-4" />
                          </Button>
                        ) : order.status_order === "siap dikirim" ? (
                          <Button
                            onClick={() =>
                              updateStatus(
                                order.id_order,
                                "dalam pengantaran",
                                "Laundry bersih Anda sedang dalam perjalanan ke alamat tujuan."
                              )
                            }
                            className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black h-12 rounded-2xl"
                          >
                            Ambil & Antar Laundry <Truck className="ml-2 w-4 h-4" />
                          </Button>
                        ) : ["diantar", "dalam pengantaran"].includes(order.status_order) ? (
                          <Button
                            disabled={isBusy}
                            onClick={() =>
                              handleProofAndUpdate(
                                order.id_order,
                                "delivery",
                                "selesai diterima",
                                "Paket telah diterima pelanggan dengan bukti foto."
                              )
                            }
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black h-12 rounded-2xl"
                          >
                            {isBusy ? <Loader2 className="mr-2 w-4 h-4 animate-spin" /> : <Camera className="mr-2 w-4 h-4" />}
                            Upload Bukti & Selesaikan Pengantaran
                          </Button>
                        ) : null}

                        <Button
                          variant="ghost"
                          title="Buka Navigasi Google Maps"
                          onClick={() => {
                            const targetAddr = order.status_order.includes("pickup")
                              ? order.alamat_pickup
                              : order.alamat_delivery;
                            window.open(
                              `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(targetAddr || "Cikarang")}`,
                              "_blank"
                            );
                          }}
                          className="h-12 w-12 rounded-2xl bg-slate-50 text-slate-600 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Navigation className="w-5 h-5" />
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-16 bg-white rounded-[32px] border border-slate-100 shadow-sm border-dashed">
              <CheckCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-lg font-black text-slate-900 uppercase">Semua Tugas Selesai!</h3>
              <p className="text-sm text-slate-500 font-medium italic mt-1">
                Pastikan status ONLINE untuk menerima tugas pickup & delivery baru.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-[32px] border border-slate-100 shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2 pb-4 border-b border-slate-100">
            <h2 className="font-black text-slate-900 uppercase">Riwayat Perjalanan Kurir</h2>
            <span className="text-xs font-bold text-emerald-600">
              Estimasi Total Ongkir Selesai: Rp {Number(historyData.summary?.totalOngkir || 0).toLocaleString("id-ID")}
            </span>
          </div>
          {(historyData.trips || []).length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">Belum ada riwayat perjalanan.</p>
          ) : (
            <div className="space-y-3">
              {historyData.trips.map((trip: any) => (
                <div key={trip.id_order} className="p-4 rounded-2xl border border-slate-100 flex justify-between items-center">
                  <div>
                    <p className="font-bold text-slate-900 text-sm">
                      #{trip.kode_order} · {trip.layanan?.nama_layanan}
                    </p>
                    <p className="text-xs text-slate-500">{trip.alamat_pickup}</p>
                    <div className="flex gap-2 mt-1">
                      <Badge className="bg-slate-100 text-slate-700 border-none text-[10px] uppercase">{trip.status_order}</Badge>
                      {trip.foto_bukti_pickup && (
                        <a href={trip.foto_bukti_pickup} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-blue-600 underline">
                          Bukti Pickup
                        </a>
                      )}
                      {trip.foto_bukti_delivery && (
                        <a href={trip.foto_bukti_delivery} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-emerald-600 underline">
                          Bukti Delivery
                        </a>
                      )}
                    </div>
                  </div>
                  <p className="font-black text-emerald-600 text-sm">
                    Rp {Number(trip.ongkir || 0).toLocaleString("id-ID")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
