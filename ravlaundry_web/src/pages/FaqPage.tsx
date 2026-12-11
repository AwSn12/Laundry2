import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, HelpCircle, Loader2, Search, MessageCircle, AlertCircle } from "lucide-react";
import api from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface FaqItem {
  id: number;
  category: string;
  question: string;
  answer: string;
}

export default function FaqPage() {
  const [items, setItems] = useState<FaqItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState("Semua");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await api.get("/faq");
      setItems(res.data?.items || []);
      setCategories(res.data?.categories || []);
    } catch {
      setError("Gagal memuat FAQ. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      const catOk = activeCategory === "Semua" || i.category === activeCategory;
      const qOk = !q || i.question.toLowerCase().includes(q) || i.answer.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [items, activeCategory, query]);

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 bg-blue-600 rounded-2xl shadow-lg shadow-blue-200">
          <HelpCircle className="w-7 h-7 text-white" />
        </div>
        <h1 className="text-3xl font-black text-slate-900">Pusat Bantuan & FAQ</h1>
        <p className="text-slate-500 text-sm">Jawaban atas pertanyaan yang sering diajukan seputar RAVLaundry.</p>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-3.5 w-4 h-4 text-slate-400" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari pertanyaan... (mis. promo, pembayaran)"
          aria-label="Cari FAQ"
          className="pl-10 h-11 bg-white"
        />
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kategori FAQ">
        {["Semua", ...categories].map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={activeCategory === c}
            onClick={() => setActiveCategory(c)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              activeCategory === c ? "bg-blue-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-blue-50"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : error ? (
        <div className="text-center py-12 space-y-3">
          <AlertCircle className="w-8 h-8 mx-auto text-red-400" />
          <p className="text-sm text-slate-600">{error}</p>
          <Button onClick={load} variant="outline">
            Coba Lagi
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-slate-400 text-sm">Tidak ada pertanyaan yang cocok dengan pencarian Anda.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((f) => {
            const open = openId === f.id;
            return (
              <div key={f.id} className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : f.id)}
                  aria-expanded={open}
                  className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left cursor-pointer hover:bg-slate-50"
                >
                  <span className="font-bold text-slate-800 text-sm">{f.question}</span>
                  <ChevronDown className={`w-4 h-4 text-blue-600 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {open && (
                  <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-50 pt-3">
                    {f.answer}
                    <p className="mt-2 text-[10px] uppercase tracking-wider font-bold text-blue-500">{f.category}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="bg-blue-50 border border-blue-100 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MessageCircle className="w-6 h-6 text-blue-600" />
          <p className="text-sm text-slate-700">
            Tidak menemukan jawaban? Tanya chatbot (setelah login) atau hubungi admin.
          </p>
        </div>
        <a
          href="https://wa.me/6281993674463?text=Halo%20Admin%20RAVLaundry"
          target="_blank"
          rel="noreferrer"
          className="text-sm font-bold text-blue-600 hover:underline"
        >
          Hubungi Admin (WhatsApp)
        </a>
      </div>
      <p className="text-center text-xs text-slate-400">
        <Link to="/" className="hover:text-blue-600">
          Kembali ke beranda
        </Link>
      </p>
    </div>
  );
}
