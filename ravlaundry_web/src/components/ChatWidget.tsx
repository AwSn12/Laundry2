import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bot, Loader2, Send, X, MessageCircle, BookOpen, AlertCircle } from "lucide-react";
import api from "@/lib/api";

interface Msg {
  role: "user" | "model";
  text: string;
  source?: string;
  error?: boolean;
}

const MAX_LEN = 500;
const SUGGESTIONS = ["Bagaimana cara memesan laundry?", "Bagaimana cara pakai promo?", "Metode pembayaran apa saja?"];

// Halaman di mana widget disembunyikan agar tidak menutupi aksi penting (checkout)
const HIDDEN_ON = ["/order", "/login", "/register"];

export default function ChatWidget() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const token = localStorage.getItem("token");

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, open]);

  if (!token || HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || loading) return;
    if (message.length > MAX_LEN) {
      setMessages((m) => [...m, { role: "model", text: `Pesan terlalu panjang (maksimal ${MAX_LEN} karakter).`, error: true }]);
      return;
    }
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { role: "user", text: message }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.post("/ai/chat", { message, history });
      setMessages((m) => [...m, { role: "model", text: res.data.reply, source: res.data.source }]);
    } catch (err: any) {
      const msg = err?.response?.data?.error || "Tidak dapat terhubung ke chatbot. Periksa koneksi Anda lalu coba lagi.";
      setMessages((m) => [...m, { role: "model", text: msg, error: true }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka chatbot bantuan"
          className="fixed bottom-4 right-4 z-40 w-12 h-12 rounded-full bg-blue-600 text-white shadow-lg shadow-blue-300 flex items-center justify-center hover:bg-blue-700 transition-colors cursor-pointer"
        >
          <MessageCircle className="w-6 h-6" />
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Chatbot RAVLaundry"
          className="fixed z-50 bottom-0 right-0 sm:bottom-4 sm:right-4 w-full sm:w-96 h-[75vh] sm:h-[32rem] bg-white sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        >
          <div className="bg-blue-600 text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5" />
              <div>
                <p className="text-sm font-bold leading-none">Asisten RAVLaundry</p>
                <p className="text-[10px] opacity-80">AI • bukan manusia</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link to="/faq" onClick={() => setOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10" title="Buka FAQ">
                <BookOpen className="w-4 h-4" />
              </Link>
              <button type="button" onClick={() => setOpen(false)} aria-label="Tutup chatbot" className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50">
            {messages.length === 0 && (
              <div className="text-center pt-6 space-y-3">
                <Bot className="w-10 h-10 mx-auto text-blue-300" />
                <p className="text-sm text-slate-500">Halo! Tanyakan seputar cara memesan, pembayaran, promo, dan tracking.</p>
                <div className="flex flex-col gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(s)}
                      className="text-xs text-blue-700 bg-white border border-blue-100 rounded-xl px-3 py-2 hover:bg-blue-50 cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap break-words ${
                    m.role === "user"
                      ? "bg-blue-600 text-white rounded-br-sm"
                      : m.error
                        ? "bg-red-50 text-red-700 border border-red-100 rounded-bl-sm"
                        : "bg-white text-slate-700 border border-slate-100 rounded-bl-sm"
                  }`}
                >
                  {m.error && <AlertCircle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />}
                  {m.text}
                  {m.source === "faq" && (
                    <Link to="/faq" onClick={() => setOpen(false)} className="block mt-1 text-[11px] font-bold text-blue-600 hover:underline">
                      Lihat semua FAQ →
                    </Link>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-100 rounded-2xl px-3.5 py-2 text-sm text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Mengetik...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="p-3 border-t border-slate-100 bg-white flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={MAX_LEN}
              placeholder="Tulis pertanyaan..."
              aria-label="Pesan chatbot"
              className="flex-1 h-10 rounded-xl border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Kirim pesan"
              className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
