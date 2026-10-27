import { motion } from "motion/react";
import { ArrowLeft, Send, Search, MessageCircle, Paperclip, X, FileText, Download, ZoomIn } from "lucide-react";
import { useState, useRef, useEffect, useCallback } from "react";
import { api } from "../../lib/api";
import { useUser } from "../context/UserContext";
import { optimizarImagen } from "../../lib/imagenes";
import { alRecibir, tiempoRealConectado } from "../../lib/tiempoReal";
import mgyjLogo from "@/imports/logo-mgyj.png";

interface MensajesProps {
  onNavigate: (view: string) => void;
  productId?: string;
}

interface Conversation {
  id: number;
  other_user_id: string;
  other_name: string;
  other_avatar: string;
  last_message?: string;
  last_time?: string;
  unread: number;
}

interface Message {
  id: number;
  sender_id: string;
  content: string;
  is_image: boolean;
  created_at: string;
}

export function Mensajes({ onNavigate, productId }: MensajesProps) {
  const { currentUser } = useUser();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  // ── Cargar conversaciones ──────────────────────────────────
  const loadConversations = useCallback(async (silencioso = false) => {
    if (!currentUser) return;
    if (!silencioso) setLoading(true);

    try {
      const { conversations: convs } = await api.get<{ conversations: Conversation[] }>("/conversations");
      setConversations(
        convs.map((c) => ({
          ...c,
          last_time: c.last_time
            ? new Date(c.last_time).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })
            : undefined,
        }))
      );
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  // ── Iniciar/encontrar conversación desde producto ──────────
  useEffect(() => {
    if (!currentUser || !productId) { loadConversations(); return; }

    const pid = parseInt(productId);
    if (!Number.isInteger(pid) || pid <= 0) { loadConversations(); return; }

    const initConversation = async () => {
      try {
        // El servidor toma el vendedor, el nombre y el precio del producto.
        const { conversationId, suggestedMessage } = await api.post<{ conversationId: number; suggestedMessage?: string }>("/conversations/start", {
          productId: pid,
        });
        await loadConversations();
        setSelectedConvId(conversationId);
        // El mensaje sobre el producto queda escrito en la caja, sin enviarse:
        // el comprador lo envía con Enter o lo cambia.
        if (suggestedMessage) {
          setDraft((d) => (d.trim() ? d : suggestedMessage)); // no pisa lo que ya escribió
          setTimeout(() => draftRef.current?.focus(), 50);
        }
      } catch {
        await loadConversations();
      }
    };

    initConversation();
  }, [currentUser, productId]);

  useEffect(() => {
    if (!productId) loadConversations();
  }, [loadConversations]);

  // ── Cargar mensajes ────────────────────────────────────────
  const loadMessages = useCallback(async (convId: number) => {
    const { messages: list } = await api.get<{ messages: Message[] }>(`/conversations/${convId}/messages`);
    setMessages(list);
  }, []);

  useEffect(() => {
    if (!selectedConvId) return;
    loadMessages(selectedConvId);

    // Los mensajes nuevos llegan al instante por el canal de tiempo real.
    // Respaldo: si ese canal no está conectado, se consulta cada 4 s.
    const interval = setInterval(() => {
      if (!tiempoRealConectado()) loadMessages(selectedConvId);
    }, 4000);

    return () => clearInterval(interval);
  }, [selectedConvId, loadMessages]);

  useEffect(() => alRecibir((e) => {
    if (e.tipo !== "message") return;
    if (e.datos.conversationId === selectedConvId) loadMessages(selectedConvId).catch(() => {});
    loadConversations(true).catch(() => {});
  }), [selectedConvId, loadMessages, loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Enviar mensaje ─────────────────────────────────────────
  const handleSend = async (content?: string) => {
    const text = content ?? draft.trim();
    if (!text || !selectedConvId || !currentUser) return;

    // UI optimista: mostrar inmediatamente sin esperar Supabase
    const tempId = -(Date.now());
    const optimistic: Message = {
      id: tempId,
      sender_id: currentUser.id,
      content: text,
      is_image: isImage(text),
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    setSending(true);

    // Enviar al backend y reemplazar el mensaje temporal con el real.
    // El servidor se encarga de actualizar la conversación y de crear
    // la notificación para el destinatario.
    try {
      const { message: inserted } = await api.post<{ message: { id: number; created_at: string; content?: string } }>(
        `/conversations/${selectedConvId}/messages`,
        { content: text }
      );
      // Las fotos vuelven como ruta de archivo (/uploads/chat/…).
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, id: inserted.id, content: inserted.content ?? m.content } : m))
      );
    } catch (err) {
      console.error("Error al enviar el mensaje:", err);
      // No se envió: se quita de la pantalla y se explica por qué.
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      alert(err instanceof Error ? err.message : "No se pudo enviar el mensaje.");
    } finally {
      setSending(false);
    }
  };

  // ── Adjuntar cualquier archivo ─────────────────────────────
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/")) {
      optimizarImagen(file).then((data) => handleSend(data));
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const data = ev.target?.result as string;
      if (file.type.startsWith("image/")) {
        // Imagen: enviar base64 directamente
        handleSend(data);
      } else {
        // Otro archivo: empaquetar con metadatos
        const payload = `__FILE__:${JSON.stringify({ name: file.name, type: file.type, size: file.size, data })}`;
        handleSend(payload);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // ── Helpers para renderizar mensajes ──────────────────────
  // Foto del chat: archivo en el servidor o, en mensajes antiguos, base64.
  const isImage = (content: string) => content.startsWith("data:image/") || content.startsWith("/uploads/chat/");
  const isFile  = (content: string) => content.startsWith("__FILE__:");
  const parseFile = (content: string) => {
    try { return JSON.parse(content.slice("__FILE__:".length)) as { name: string; type: string; size: number; data: string }; }
    catch { return null; }
  };
  const fmtSize = (bytes: number) => bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const filteredConvs = conversations.filter((c) =>
    c.other_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedConv = conversations.find((c) => c.id === selectedConvId);

  return (
    <div className="size-full bg-background overflow-hidden flex flex-col">
      {/* Header */}
      <motion.div
        initial={{ y: -10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="bg-white border-b border-border px-4 py-3 flex items-center gap-3 flex-shrink-0 shadow-sm"
      >
        <button aria-label="Volver" onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="font-semibold text-foreground">Mensajes</h2>
        <button onClick={() => onNavigate("dashboard")} className="ml-auto rounded-lg" aria-label="MGYJ MARKET — ir al inicio">
          <img src={mgyjLogo} alt="" className="h-8 w-auto" />
        </button>
      </motion.div>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar conversaciones */}
        <div className={`w-full md:w-72 flex-shrink-0 border-r border-border bg-white flex flex-col ${selectedConvId ? "hidden md:flex" : "flex"}`}>
          <div className="p-3 border-b border-border">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Buscar conversación..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-muted rounded-xl border-0 focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/30"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Cargando...</div>
            ) : filteredConvs.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full py-12 px-4 text-center">
                <MessageCircle className="w-10 h-10 text-muted-foreground mb-3" />
                <p className="text-sm text-muted-foreground">No tienes conversaciones aún.</p>
                <p className="text-xs text-muted-foreground mt-1">Contacta a un vendedor desde un producto.</p>
              </div>
            ) : (
              filteredConvs.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => { if (conv.id !== selectedConvId) setDraft(""); setSelectedConvId(conv.id); }}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 hover:bg-muted/60 transition-colors text-left border-b border-border/50 ${selectedConvId === conv.id ? "bg-[#1a2e5a]/8 border-l-4 border-l-[#1a2e5a]" : ""}`}
                >
                  <div className="w-10 h-10 bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0 overflow-hidden">
                    {conv.other_avatar ? (
                      <img src={conv.other_avatar} alt="" className="w-full h-full object-cover" />
                    ) : (
                      conv.other_name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-foreground truncate">{conv.other_name}</p>
                      <span className="text-xs text-muted-foreground ml-1 flex-shrink-0">{conv.last_time}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{conv.last_message || "Inicia una conversación"}</p>
                      {conv.unread > 0 && (
                        <span className="ml-1 flex-shrink-0 w-5 h-5 bg-[#1a2e5a] text-white text-xs rounded-full flex items-center justify-center">{conv.unread}</span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Panel de chat */}
        <div className={`flex-1 flex flex-col ${selectedConvId ? "flex" : "hidden md:flex"}`}>
          {!selectedConvId || !selectedConv ? (
            <div className="flex-1 flex items-center justify-center bg-muted/20">
              <div className="text-center">
                <MessageCircle className="w-14 h-14 text-muted-foreground mx-auto mb-3" />
                <p className="text-muted-foreground text-sm">Selecciona una conversación</p>
              </div>
            </div>
          ) : (
            <>
              {/* Header del chat */}
              <div className="bg-white border-b border-border px-4 py-3 flex items-center gap-3 flex-shrink-0">
                <button aria-label="Volver" className="md:hidden p-1 hover:bg-muted rounded-lg" onClick={() => setSelectedConvId(null)}>
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                  {selectedConv.other_avatar ? (
                    <img src={selectedConv.other_avatar} alt="" className="w-full h-full object-cover" />
                  ) : selectedConv.other_name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{selectedConv.other_name}</p>
                </div>
              </div>

              {/* Mensajes */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/10">
                {messages.length === 0 && (
                  <div className="text-center py-8">
                    <p className="text-sm text-muted-foreground">Inicia la conversación</p>
                  </div>
                )}
                {messages.map((msg) => {
                  const isMe = msg.sender_id === currentUser?.id;
                  const img = isImage(msg.content);
                  const file = isFile(msg.content) ? parseFile(msg.content) : null;
                  const bubbleBase = isMe
                    ? "bg-[#1a2e5a] text-white rounded-br-sm"
                    : "bg-white text-foreground rounded-bl-sm border border-border";
                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                    >
                      <div className={`max-w-xs md:max-w-sm rounded-2xl shadow-sm overflow-hidden ${bubbleBase}`}>
                        {img ? (
                          <div className="relative group cursor-zoom-in" onClick={() => setLightboxSrc(msg.content)}>
                            <img src={msg.content} className="max-w-full max-h-56 object-cover block" alt="imagen" />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                              <ZoomIn className="w-7 h-7 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                            </div>
                          </div>
                        ) : file ? (
                          <div className="flex items-center gap-3 px-4 py-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${isMe ? "bg-white/20" : "bg-[#1a2e5a]/10"}`}>
                              <FileText className={`w-5 h-5 ${isMe ? "text-white" : "text-[#1a2e5a]"}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{file.name}</p>
                              <p className={`text-xs ${isMe ? "text-white/60" : "text-muted-foreground"}`}>{fmtSize(file.size)}</p>
                            </div>
                            <a
                              href={file.data}
                              download={file.name}
                              onClick={(e) => e.stopPropagation()}
                              className={`p-1.5 rounded-lg transition-colors flex-shrink-0 ${isMe ? "hover:bg-white/20 text-white" : "hover:bg-muted text-[#1a2e5a]"}`}
                              title="Descargar"
                              aria-label="Descargar"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                          </div>
                        ) : (
                          <p className="px-4 py-2.5 text-sm leading-relaxed">{msg.content}</p>
                        )}
                        <p className={`text-xs px-4 pb-2 ${isMe ? "text-white/60 text-right" : "text-muted-foreground"}`}>
                          {new Date(msg.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                    </motion.div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div className="bg-white border-t border-border p-3 flex items-end gap-2 flex-shrink-0">
                <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 text-muted-foreground hover:text-[#1a2e5a] hover:bg-muted rounded-xl transition-colors flex-shrink-0"
                  title="Adjuntar imagen"
                  aria-label="Adjuntar imagen"
                >
                  <Paperclip className="w-5 h-5" />
                </button>
                <textarea
                  ref={draftRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Escribe un mensaje..."
                  rows={1}
                  className="flex-1 px-4 py-2.5 bg-muted rounded-xl text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/30 max-h-32 overflow-y-auto"
                />
                <motion.button aria-label="Enviar mensaje"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => handleSend()}
                  disabled={!draft.trim() || sending}
                  className="w-10 h-10 flex items-center justify-center bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow hover:shadow-md transition-all disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                </motion.button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lightbox de imagen */}
      {lightboxSrc && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button aria-label="Cerrar"
            onClick={() => setLightboxSrc(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
          <motion.img
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", damping: 20 }}
            src={lightboxSrc}
            alt="Imagen ampliada"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain rounded-xl shadow-2xl"
          />
        </motion.div>
      )}
    </div>
  );
}
