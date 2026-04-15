"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Send,
  MessageCircle,
  Phone,
  User,
  Loader2,
  WifiOff,
  Wifi,
  ChevronDown,
  ArrowDown,
  RefreshCw,
} from "lucide-react";

interface Chat {
  id: string;
  remoteJid: string;
  phone: string;
  name: string;
  profilePicUrl: string | null;
  lastMessage: string;
  lastMessageFromMe: boolean;
  lastMessageAt: string;
  unreadCount: number;
  student: {
    id: string;
    name: string;
    email: string;
    status: string;
    healthScore: number;
  } | null;
}

interface Message {
  id: string;
  keyId: string;
  fromMe: boolean;
  remoteJid: string;
  pushName: string | null;
  type: string;
  text: string;
  timestamp: number;
  date: string;
  source: string;
  status: string | null;
}

interface WhatsAppStatus {
  connected: boolean;
  state: string;
  profileName: string | null;
  profilePicUrl: string | null;
  chatCount: number;
  messageCount: number;
}

function timeAgo(dateStr: string) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return "agora";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d`;
  return d.toLocaleDateString("pt-BR");
}

function formatTime(timestamp: number) {
  return new Date(timestamp * 1000).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDateHeader(timestamp: number) {
  const d = new Date(timestamp * 1000);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default function MessagesPage() {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [messageText, setMessageText] = useState("");
  const [loadingChats, setLoadingChats] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load WhatsApp status
  useEffect(() => {
    fetch("/api/whatsapp/status")
      .then((r) => r.ok ? r.json() : null)
      .then(setStatus)
      .catch(() => null);
  }, []);

  // Load chats
  const loadChats = useCallback(() => {
    setLoadingChats(true);
    fetch("/api/whatsapp/chats")
      .then((r) => r.ok ? r.json() : { chats: [] })
      .then((d) => setChats(d.chats || []))
      .catch(() => setChats([]))
      .finally(() => setLoadingChats(false));
  }, []);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  // Load messages for selected chat
  useEffect(() => {
    if (!selectedChat) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    setPage(1);
    fetch(`/api/whatsapp/messages?remoteJid=${encodeURIComponent(selectedChat.remoteJid)}&page=1`)
      .then((r) => r.ok ? r.json() : { messages: [] })
      .then((d) => {
        setMessages(d.messages || []);
        setTotalPages(d.pages || 1);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
      })
      .catch(() => setMessages([]))
      .finally(() => setLoadingMessages(false));
  }, [selectedChat]);

  // Load more (older) messages
  function loadMoreMessages() {
    if (!selectedChat || page >= totalPages) return;
    const nextPage = page + 1;
    setPage(nextPage);
    fetch(`/api/whatsapp/messages?remoteJid=${encodeURIComponent(selectedChat.remoteJid)}&page=${nextPage}`)
      .then((r) => r.ok ? r.json() : { messages: [] })
      .then((d) => {
        const older = (d.messages || []).reverse();
        setMessages((prev) => [...older, ...prev]);
      })
      .catch(() => {});
  }

  // Send message
  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!messageText.trim() || !selectedChat || sending) return;

    const text = messageText.trim();
    setMessageText("");
    setSending(true);

    // Optimistic add
    const optimistic: Message = {
      id: `temp-${Date.now()}`,
      keyId: "",
      fromMe: true,
      remoteJid: selectedChat.remoteJid,
      pushName: "Voce",
      type: "conversation",
      text,
      timestamp: Math.floor(Date.now() / 1000),
      date: new Date().toISOString(),
      source: "web",
      status: "PENDING",
    };
    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);

    try {
      await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number: selectedChat.phone, text }),
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === optimistic.id ? { ...m, status: "SERVER_ACK" } : m))
      );
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === optimistic.id ? { ...m, status: "ERROR" } : m))
      );
    } finally {
      setSending(false);
    }
  }

  // Filter chats
  const filteredChats = searchQuery
    ? chats.filter(
        (c) =>
          c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.phone.includes(searchQuery) ||
          c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : chats;

  // Group messages by date
  function getDateGroups(msgs: Message[]) {
    const groups: { date: string; messages: Message[] }[] = [];
    let currentDate = "";
    for (const m of msgs) {
      const dateHeader = formatDateHeader(m.timestamp);
      if (dateHeader !== currentDate) {
        currentDate = dateHeader;
        groups.push({ date: dateHeader, messages: [] });
      }
      groups[groups.length - 1].messages.push(m);
    }
    return groups;
  }

  const dateGroups = getDateGroups(messages);

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      {/* Header */}
      <div className="flex items-center justify-between px-1 py-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-50">WhatsApp</h1>
          <div className="flex items-center gap-2 mt-0.5">
            {status?.connected ? (
              <span className="flex items-center gap-1 text-xs text-success-500">
                <Wifi className="h-3 w-3" /> Conectado — {status.profileName}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-destructive-500">
                <WifiOff className="h-3 w-3" /> Desconectado
              </span>
            )}
            {status && (
              <span className="text-[10px] text-neutral-500">
                {status.chatCount} chats | {status.messageCount.toLocaleString("pt-BR")} msgs
              </span>
            )}
          </div>
        </div>
        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={loadChats}>
          <RefreshCw className="h-3 w-3" /> Atualizar
        </Button>
      </div>

      {/* Main Layout */}
      <div className="flex flex-1 gap-3 min-h-0">
        {/* ==================== CHAT LIST ==================== */}
        <Card className="w-[360px] flex-shrink-0 flex flex-col overflow-hidden">
          {/* Search */}
          <div className="p-3 border-b border-neutral-800/60">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
              <Input
                placeholder="Buscar conversa..."
                className="pl-8 h-8 text-xs"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Chat list */}
          <div className="flex-1 overflow-y-auto">
            {loadingChats ? (
              <div className="flex flex-col items-center justify-center py-12">
                <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
                <p className="text-[11px] text-neutral-500 mt-2">Carregando conversas...</p>
              </div>
            ) : filteredChats.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12">
                <MessageCircle className="h-8 w-8 text-neutral-700" />
                <p className="text-xs text-neutral-500 mt-2">Nenhuma conversa</p>
              </div>
            ) : (
              filteredChats.map((chat) => (
                <button
                  key={chat.id}
                  className={`w-full flex items-start gap-2.5 px-3 py-2.5 text-left transition-colors border-b border-neutral-800/30 ${
                    selectedChat?.id === chat.id
                      ? "bg-primary-500/10 border-l-2 border-l-primary-500"
                      : "hover:bg-neutral-800/40"
                  }`}
                  onClick={() => setSelectedChat(chat)}
                >
                  {/* Avatar */}
                  {chat.profilePicUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={chat.profilePicUrl}
                      alt=""
                      className="h-9 w-9 rounded-full object-cover flex-shrink-0"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-800 flex-shrink-0">
                      <User className="h-4 w-4 text-neutral-500" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[13px] font-medium text-neutral-100 truncate">
                        {chat.name}
                      </p>
                      <span className="text-[10px] text-neutral-500 flex-shrink-0">
                        {timeAgo(chat.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 mt-0.5">
                      <p className="text-[11px] text-neutral-500 truncate">
                        {chat.lastMessageFromMe && (
                          <span className="text-neutral-400">Voce: </span>
                        )}
                        {chat.lastMessage || "..."}
                      </p>
                      {chat.unreadCount > 0 && (
                        <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-success-500 px-1 text-[9px] font-bold text-white flex-shrink-0">
                          {chat.unreadCount}
                        </span>
                      )}
                    </div>
                    {chat.student && (
                      <Badge
                        variant={chat.student.status === "ACTIVE" ? "success" : "secondary"}
                        className="mt-1 text-[9px]"
                        dot
                      >
                        Aluno — {chat.student.name.split(" ")[0]}
                      </Badge>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        {/* ==================== CHAT WINDOW ==================== */}
        <Card className="flex-1 flex flex-col overflow-hidden relative">
          {!selectedChat ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <div className="h-16 w-16 rounded-full bg-neutral-800/60 flex items-center justify-center">
                <MessageCircle className="h-8 w-8 text-neutral-600" />
              </div>
              <p className="text-sm text-neutral-400">Selecione uma conversa</p>
              <p className="text-xs text-neutral-600">Escolha um chat na lista ao lado</p>
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-800/60">
                <div className="flex items-center gap-3">
                  {selectedChat.profilePicUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={selectedChat.profilePicUrl}
                      alt=""
                      className="h-9 w-9 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-800">
                      <User className="h-4 w-4 text-neutral-500" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-medium text-neutral-100">{selectedChat.name}</p>
                    <p className="text-[11px] text-neutral-500 flex items-center gap-1">
                      <Phone className="h-2.5 w-2.5" />
                      +{selectedChat.phone.slice(0, 2)} {selectedChat.phone.slice(2, 4)} {selectedChat.phone.slice(4, 9)}-{selectedChat.phone.slice(9)}
                    </p>
                  </div>
                </div>
                {selectedChat.student && (
                  <div className="text-right">
                    <Badge variant={selectedChat.student.status === "ACTIVE" ? "success" : "secondary"} dot>
                      {selectedChat.student.status === "ACTIVE" ? "Ativo" : selectedChat.student.status}
                    </Badge>
                    <p className="text-[10px] text-neutral-500 mt-0.5">{selectedChat.student.email}</p>
                  </div>
                )}
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
                {/* Load more button */}
                {page < totalPages && (
                  <div className="flex justify-center py-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[11px] text-neutral-400 gap-1"
                      onClick={loadMoreMessages}
                    >
                      <ChevronDown className="h-3 w-3 rotate-180" /> Carregar mensagens anteriores
                    </Button>
                  </div>
                )}

                {loadingMessages ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex items-center justify-center py-12">
                    <p className="text-xs text-neutral-500">Nenhuma mensagem</p>
                  </div>
                ) : (
                  dateGroups.map((group) => (
                    <div key={group.date}>
                      {/* Date divider */}
                      <div className="flex items-center justify-center py-2">
                        <span className="rounded-full bg-neutral-800/80 px-3 py-0.5 text-[10px] font-medium text-neutral-400">
                          {group.date}
                        </span>
                      </div>

                      {group.messages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex mb-1 ${msg.fromMe ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[70%] rounded-2xl px-3.5 py-2 ${
                              msg.fromMe
                                ? "bg-primary-500/15 border border-primary-500/20 rounded-br-sm"
                                : "bg-neutral-800/60 border border-neutral-700/40 rounded-bl-sm"
                            }`}
                          >
                            {!msg.fromMe && msg.pushName && (
                              <p className="text-[10px] font-semibold text-primary-500 mb-0.5">
                                {msg.pushName}
                              </p>
                            )}
                            <p className="text-[13px] text-neutral-100 whitespace-pre-wrap break-words leading-relaxed">
                              {msg.text}
                            </p>
                            <div className="flex items-center justify-end gap-1 mt-0.5">
                              <span className="text-[9px] text-neutral-500">
                                {formatTime(msg.timestamp)}
                              </span>
                              {msg.fromMe && msg.status && (
                                <span className={`text-[9px] ${
                                  msg.status === "READ" ? "text-primary-500" :
                                  msg.status === "ERROR" ? "text-destructive-500" :
                                  "text-neutral-500"
                                }`}>
                                  {msg.status === "READ" ? "✓✓" :
                                   msg.status === "DELIVERY_ACK" ? "✓✓" :
                                   msg.status === "SERVER_ACK" ? "✓" :
                                   msg.status === "PENDING" ? "⏳" :
                                   msg.status === "ERROR" ? "✕" : "✓"}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Scroll to bottom FAB */}
              {messages.length > 20 && (
                <div className="absolute bottom-20 right-8">
                  <button
                    onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-800 border border-neutral-700 shadow-lg hover:bg-neutral-700 transition-colors"
                  >
                    <ArrowDown className="h-3.5 w-3.5 text-neutral-300" />
                  </button>
                </div>
              )}

              {/* Message input */}
              <form onSubmit={handleSend} className="border-t border-neutral-800/60 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Digite uma mensagem..."
                    className="flex-1 h-10 text-sm"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    disabled={sending}
                    autoFocus
                  />
                  <Button
                    type="submit"
                    disabled={!messageText.trim() || sending}
                    className="h-10 w-10 p-0"
                    title="Enviar"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
