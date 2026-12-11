import { BrowserRouter as Router, Routes, Route, Link, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Toaster } from "@/components/ui/sonner";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import UserDashboard from "./pages/UserDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import KurirDashboard from "./pages/KurirDashboard";
import MerchantDashboard from "./pages/MerchantDashboard";
import FaqPage from "./pages/FaqPage";
import ChatWidget from "./components/ChatWidget";
import OrderPage from "./pages/OrderPage";
import TrackingPage from "./pages/TrackingPage";
import LaundryTerdekat from "./pages/LaundryTerdekat";
import { Button } from "./components/ui/button";
import { WashingMachine, LogOut, Menu, X, Navigation, Bell, CheckCheck } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import api from "./lib/api";

function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const token = localStorage.getItem("token");
  const user = JSON.parse(localStorage.getItem("user") || "null");
  const navigate = useNavigate();

  const fetchNotifications = async () => {
    if (!localStorage.getItem("token")) return;
    try {
      const res = await api.get("/notifications?limit=20");
      setNotifications(res.data?.notifications || []);
      setUnreadCount(Number(res.data?.unreadCount || 0));
    } catch {
      // silent
    }
  };

  useEffect(() => {
    if (!token) return;
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 30000);
    return () => clearInterval(timer);
  }, [token]);

  const markNotifRead = async (id: number) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      fetchNotifications();
    } catch {
      // silent
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch("/notifications/read-all");
      fetchNotifications();
    } catch {
      // silent
    }
  };

  const normalizedRole = (() => {
    const raw = (user?.role_key || user?.role || "").toString().toUpperCase();
    if (raw === "ADMIN" || raw === "SUPER_ADMIN") return "super_admin";
    if (raw === "MERCHANT" || raw === "ADMIN_LAUNDRY") return "merchant";
    if (raw === "KURIR" || raw === "COURIER") return "courier";
    return "customer";
  })();

  const dashboardPath =
    normalizedRole === "super_admin"
      ? "/admin"
      : normalizedRole === "merchant"
        ? "/merchant"
        : normalizedRole === "courier"
          ? "/kurir"
          : "/dashboard";

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link to="/" className="flex items-center space-x-2">
            <div className="p-2 bg-blue-600 rounded-lg shadow-sm shadow-blue-200">
              <WashingMachine className="w-6 h-6 text-white" />
            </div>
            <span className="text-xl font-extrabold tracking-tight text-[#0F172A]">RAV<span className="text-blue-600">Laundry</span></span>
          </Link>

          {/* Desktop Menu */}
          <div className="hidden md:flex items-center space-x-8">
            <Link to="/" className="text-sm font-semibold text-slate-500 hover:text-blue-600 transition-colors">Home</Link>
            <button
              type="button"
              onClick={() => {
                navigate("/");
                setTimeout(() => document.getElementById("services")?.scrollIntoView({ behavior: "smooth" }), 80);
              }}
              className="text-sm font-semibold text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
            >
              Layanan
            </button>
            <Link to="/laundry-terdekat" className="text-sm font-semibold text-slate-500 hover:text-blue-600 transition-colors flex items-center gap-1"><Navigation className="w-3.5 h-3.5" /> Terdekat</Link>
            <Link to="/faq" className="text-sm font-semibold text-slate-500 hover:text-blue-600 transition-colors">FAQ</Link>
            {token ? (
              <>
                <Link 
                  to={dashboardPath} 
                  className="text-sm font-semibold text-slate-500 hover:text-blue-600 transition-colors"
                >
                  Dashboard
                </Link>
                <div className="flex items-center space-x-3 ml-4 pl-4 border-l border-slate-200 relative">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(!notifOpen);
                      if (!notifOpen) fetchNotifications();
                    }}
                    className="relative p-2 rounded-xl text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                    title="Notifikasi"
                  >
                    <Bell className="w-5 h-5" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                        <span className="text-sm font-extrabold text-slate-800">Notifikasi ({unreadCount} baru)</span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllRead}
                            className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCheck className="w-3.5 h-3.5" /> Tandai semua dibaca
                          </button>
                        )}
                      </div>
                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                        {notifications.length === 0 ? (
                          <p className="text-center text-xs text-slate-400 py-8">Belum ada notifikasi.</p>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id_notifikasi}
                              type="button"
                              onClick={() => !n.status_baca && markNotifRead(n.id_notifikasi)}
                              className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                                !n.status_baca ? "bg-blue-50/50" : "bg-white"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-bold text-slate-800">{n.judul}</p>
                                {!n.status_baca && <span className="w-2 h-2 rounded-full bg-blue-600 mt-1 shrink-0" />}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{n.pesan}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col items-end mr-1">
                    <span className="text-xs font-bold text-slate-900 leading-none">{user?.nama}</span>
                    <span className="text-[10px] font-bold text-blue-600 tracking-wider uppercase">
                      {normalizedRole.replace("_", " ")}
                    </span>
                  </div>
                  <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center shadow-md shadow-blue-100">
                    <span className="text-sm font-bold text-white uppercase">{user?.nama?.substring(0,2)}</span>
                  </div>
                  <Button variant="ghost" size="icon" onClick={handleLogout} className="text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl">
                    <LogOut className="w-5 h-5" />
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center space-x-4">
                <Link to="/login">
                  <Button variant="ghost" className="text-slate-600">Login</Button>
                </Link>
                <Link to="/register">
                  <Button className="bg-blue-600 hover:bg-blue-700 text-white">Join Now</Button>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Menu Button & Notification Bell */}
          <div className="md:hidden flex items-center gap-2 relative">
            {token && (
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  if (!notifOpen) fetchNotifications();
                }}
                className="relative p-2 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-blue-50"
                aria-label="Notifikasi"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            )}
            <button onClick={() => setIsOpen(!isOpen)} className="text-slate-600" aria-label="Menu">
              {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Notification Panel */}
      {token && notifOpen && (
        <div className="md:hidden px-4 pb-3 bg-white border-b border-slate-100 shadow-lg">
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-xs font-extrabold text-slate-800">Notifikasi ({unreadCount} baru)</span>
            {unreadCount > 0 && (
              <button type="button" onClick={markAllRead} className="text-xs font-semibold text-blue-600">
                Tandai semua dibaca
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <p className="text-center text-xs text-slate-400 py-4">Belum ada notifikasi.</p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id_notifikasi}
                  type="button"
                  onClick={() => !n.status_baca && markNotifRead(n.id_notifikasi)}
                  className={`w-full text-left py-2.5 ${!n.status_baca ? "bg-blue-50/40" : ""}`}
                >
                  <p className="text-xs font-bold text-slate-800">{n.judul}</p>
                  <p className="text-xs text-slate-500">{n.pesan}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Mobile Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="md:hidden bg-white border-b border-slate-100 overflow-hidden"
          >
            <div className="px-4 pt-2 pb-6 space-y-4">
              <Link to="/" onClick={() => setIsOpen(false)} className="block text-sm font-medium text-slate-600">Home</Link>
              <Link to="/laundry-terdekat" onClick={() => setIsOpen(false)} className="block text-sm font-medium text-slate-600">Laundry Terdekat</Link>
              <Link to="/faq" onClick={() => setIsOpen(false)} className="block text-sm font-medium text-slate-600">FAQ & Bantuan</Link>
              <Link to="/#services" onClick={() => setIsOpen(false)} className="block text-sm font-medium text-slate-600">Layanan</Link>
              {token ? (
                <>
                  <Link to={dashboardPath} onClick={() => setIsOpen(false)} className="block text-sm font-medium text-slate-600">Dashboard</Link>
                  <Button onClick={handleLogout} variant="outline" className="w-full justify-start text-red-500 border-red-200">
                    <LogOut className="mr-2 w-4 h-4" /> Logout
                  </Button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <Link to="/login" onClick={() => setIsOpen(false)}>
                    <Button variant="outline" className="w-full">Login</Button>
                  </Link>
                  <Link to="/register" onClick={() => setIsOpen(false)}>
                    <Button className="w-full bg-blue-600">Join</Button>
                  </Link>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

export default function App() {
  return (
    <Router>
      <div className="min-h-screen bg-slate-50 font-sans selection:bg-blue-100 selection:text-blue-900">
        <Navbar />
        <main className="pt-16 pb-12">
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/dashboard" element={<UserDashboard />} />
            <Route path="/merchant" element={<MerchantDashboard />} />
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/kurir" element={<KurirDashboard />} />
            <Route path="/order" element={<OrderPage />} />
            <Route path="/tracking/:kode" element={<TrackingPage />} />
            <Route path="/laundry-terdekat" element={<LaundryTerdekat />} />
            <Route path="/faq" element={<FaqPage />} />
          </Routes>
        </main>
        <footer className="bg-slate-900 text-slate-400 py-12 px-4 shadow-[0_-1px_0_0_rgba(255,255,255,0.05)]">
          <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <WashingMachine className="w-6 h-6 text-blue-500" />
                <span className="text-xl font-bold tracking-tight text-white italic">RAV<span className="text-blue-500">Laundry</span></span>
              </div>
              <p className="text-sm leading-relaxed">Penyedia layanan laundry online profesional nomor satu di Indonesia. Kami menjamin kebersihan dan kerapihan pakaian Anda.</p>
            </div>
            <div>
              <h4 className="text-white font-semibold mb-4">Layanan</h4>
              <ul className="space-y-2 text-sm">
                <li><Link to="/order" className="hover:text-white transition-colors">Laundry Kiloan</Link></li>
                <li><Link to="/order" className="hover:text-white transition-colors">Laundry Satuan</Link></li>
                <li><Link to="/order" className="hover:text-white transition-colors">Laundry Sepatu</Link></li>
                <li><Link to="/order" className="hover:text-white transition-colors">Laundry Karpet</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-white font-semibold mb-4">Navigasi</h4>
              <ul className="space-y-2 text-sm">
                <li><Link to="/laundry-terdekat" className="hover:text-white transition-colors">Laundry Terdekat</Link></li>
                <li><Link to="/dashboard" className="hover:text-white transition-colors">Dashboard & Promo</Link></li>
                <li><Link to="/login" className="hover:text-white transition-colors">Masuk</Link></li>
                <li><Link to="/register" className="hover:text-white transition-colors">Daftar</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-white font-semibold mb-4">Bantuan</h4>
              <ul className="space-y-2 text-sm">
                <li><a href="https://wa.me/6281993674463?text=Halo%20Admin%20RAVLaundry" target="_blank" rel="noreferrer" className="hover:text-white transition-colors">Hubungi Admin (WhatsApp)</a></li>
                <li><Link to="/laundry-terdekat" className="hover:text-white transition-colors">Cari Mitra Sekitar</Link></li>
                <li><Link to="/faq" className="hover:text-white transition-colors">FAQ</Link></li>
              </ul>
            </div>
          </div>
          <div className="max-w-7xl mx-auto mt-12 pt-8 border-t border-slate-800 text-center text-xs">
            <p>© 2026 RAVLaundry. All rights reserved. Dibuat dengan ❤️ untuk kenyamanan Anda.</p>
          </div>
        </footer>
        <Toaster position="top-center" richColors />
        <ChatWidget />
      </div>
    </Router>
  );
}
