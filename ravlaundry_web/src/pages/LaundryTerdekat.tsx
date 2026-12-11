import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  MapPin,
  Navigation,
  Star,
  Clock,
  RefreshCw,
  WashingMachine,
  ChevronRight,
  AlertCircle,
  Loader2,
  Search,
} from "lucide-react";
import api from "@/lib/api";
import { motion } from "framer-motion";

interface MitraLaundry {
  id: number;
  nama_laundry: string;
  alamat: string;
  latitude: number;
  longitude: number;
  harga_per_kg: number;
  status_aktif: boolean;
  jarak_km?: number;
}

// Haversine formula
function hitungJarak(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatJarak(km: number): string {
  if (km < 1) return `${(km * 1000).toFixed(0)} m`;
  return `${km.toFixed(1)} km`;
}

function formatHarga(harga: number): string {
  return `Rp ${harga.toLocaleString("id-ID")}/kg`;
}

export default function LaundryTerdekat() {
  const [mitraList, setMitraList] = useState<MitraLaundry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocating, setIsLocating] = useState(false);
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLon, setUserLon] = useState<number | null>(null);
  const [lokasiError, setLokasiError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const fetchMitra = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await api.get("/laundry-mitra");
      let data: MitraLaundry[] = response.data;

      if (userLat !== null && userLon !== null) {
        data = data
          .map((m) => ({
            ...m,
            jarak_km: hitungJarak(userLat, userLon, m.latitude, m.longitude),
          }))
          .sort((a, b) => (a.jarak_km ?? 999) - (b.jarak_km ?? 999));
      }

      setMitraList(data);
    } catch (error) {
      console.error("Gagal mengambil data mitra laundry:", error);
    } finally {
      setIsLoading(false);
    }
  }, [userLat, userLon]);

  useEffect(() => {
    fetchMitra();
  }, [fetchMitra]);

  const handleGetLokasi = () => {
    if (!navigator.geolocation) {
      setLokasiError("Browser tidak mendukung geolocation.");
      return;
    }
    setIsLocating(true);
    setLokasiError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLat(pos.coords.latitude);
        setUserLon(pos.coords.longitude);
        setIsLocating(false);
      },
      (err) => {
        setLokasiError("Izin lokasi ditolak. Menampilkan semua laundry.");
        setIsLocating(false);
        console.warn("Geolocation error:", err.message);
      },
      { timeout: 10000 }
    );
  };

  const filtered = mitraList.filter(
    (m) =>
      m.nama_laundry.toLowerCase().includes(search.toLowerCase()) ||
      m.alamat.toLowerCase().includes(search.toLowerCase())
  );

  const activeCount = mitraList.filter((m) => m.status_aktif).length;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pb-6 border-b border-slate-100">
        <div className="space-y-1">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight leading-none">
            Laundry <span className="text-blue-600">Terdekat</span>
          </h1>
          <p className="text-slate-500 font-medium">
            {userLat ? `📍 Menampilkan berdasarkan lokasi Anda` : "Temukan mitra laundry terbaik di sekitar Anda"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {userLat ? (
            <Badge className="bg-emerald-100 text-emerald-700 border-none font-bold px-4 py-2">
              <Navigation className="w-3 h-3 mr-1" /> GPS Aktif
            </Badge>
          ) : (
            <Button
              onClick={handleGetLokasi}
              disabled={isLocating}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold h-10 px-5 rounded-xl shadow-md shadow-blue-100"
            >
              {isLocating ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Mendeteksi...</>
              ) : (
                <><Navigation className="w-4 h-4 mr-2" /> Gunakan Lokasi Saya</>
              )}
            </Button>
          )}
          <Button
            onClick={fetchMitra}
            variant="outline"
            size="icon"
            className="h-10 w-10 border-slate-200 rounded-xl"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" />
          </Button>
        </div>
      </div>

      {/* Location error notice */}
      {lokasiError && (
        <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <p className="text-sm font-medium">{lokasiError}</p>
        </div>
      )}

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total Mitra", value: mitraList.length, color: "text-slate-900" },
          { label: "Buka Sekarang", value: activeCount, color: "text-emerald-600" },
          { label: "Tutup", value: mitraList.length - activeCount, color: "text-red-500" },
        ].map((s, i) => (
          <div key={i} className="bg-white border border-slate-100 rounded-2xl p-4 text-center shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">{s.label}</p>
            <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama laundry atau alamat..."
          className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
        />
      </div>

      {/* List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-52 bg-slate-100 rounded-3xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-[40px] border border-dashed border-slate-200">
          <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <WashingMachine className="w-10 h-10 text-slate-200" />
          </div>
          <h3 className="text-xl font-bold text-slate-900">Tidak ada laundry ditemukan</h3>
          <p className="text-slate-500 mt-2 text-sm">Coba ubah kata kunci pencarian Anda.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((mitra, index) => (
            <motion.div
              key={mitra.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.06 }}
              className="bg-white rounded-3xl border border-slate-100 shadow-sm hover:shadow-lg hover:border-blue-200 transition-all group overflow-hidden"
            >
              {/* Color strip */}
              <div className={`h-1.5 ${mitra.status_aktif ? "bg-emerald-500" : "bg-slate-300"}`} />

              <div className="p-6 space-y-4">
                <div className="flex justify-between items-start">
                  <div className="space-y-1 flex-1 mr-3">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-black text-slate-900 leading-tight group-hover:text-blue-600 transition-colors">
                        {mitra.nama_laundry}
                      </h3>
                    </div>
                    <div className="flex items-start gap-1.5 text-slate-500">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                      <p className="text-xs font-medium leading-snug line-clamp-2">{mitra.alamat}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <Badge
                      className={`border-none font-bold text-[10px] px-2.5 py-1 ${
                        mitra.status_aktif
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {mitra.status_aktif ? "🟢 Buka" : "🔴 Tutup"}
                    </Badge>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-50 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Harga</p>
                    <p className="text-xl font-black text-blue-600">{formatHarga(mitra.harga_per_kg)}</p>
                  </div>

                  {mitra.jarak_km !== undefined ? (
                    <div className="text-right space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Jarak</p>
                      <div className="flex items-center gap-1 text-slate-700 font-black">
                        <Navigation className="w-4 h-4 text-blue-500" />
                        {formatJarak(mitra.jarak_km)}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-slate-400 text-xs font-medium">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <Star className="w-3.5 h-3.5 text-slate-200" />
                    </div>
                  )}
                </div>

                {mitra.status_aktif && (
                  <Link to={`/order?mitra=${mitra.id}`}>
                    <Button
                      className="w-full bg-slate-900 hover:bg-blue-600 text-white font-bold h-10 rounded-xl transition-all group-hover:bg-blue-600"
                      size="sm"
                    >
                      Pesan Sekarang <ChevronRight className="ml-1 w-4 h-4" />
                    </Button>
                  </Link>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Info notice */}
      {!userLat && !isLoading && (
        <div className="text-center p-6 bg-blue-50 rounded-2xl border border-blue-100">
          <p className="text-sm text-blue-700 font-medium">
            💡 Klik <strong>"Gunakan Lokasi Saya"</strong> di atas untuk mengurutkan laundry berdasarkan jarak terdekat dari posisi Anda.
          </p>
        </div>
      )}
    </div>
  );
}
