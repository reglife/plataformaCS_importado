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
  Paperclip,
  Image as ImageIcon,
  FileText,
  StickyNote,
  Filter,
  Trophy,
  Star,
  ExternalLink,
  X,
  Check,
} from "lucide-react";

/* ==================== TYPES ==================== */

interface Chat {
  id: string;
  remoteJid: string;
  realJid: string;
  phone: string;
  lidNumber: string | null;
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
    successCase: { id: string; status: string } | null;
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

/* ==================== HELPERS ==================== */

function timeAgo(dateStr: string) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return "agora";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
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

function formatPhone(phone: string) {
  if (phone.length >= 12) {
    return `+${phone.slice(0, 2)} ${phone.slice(2, 4)} ${phone.slice(4, 9)}-${phone.slice(9)}`;
  }
  return phone;
}

/* ==================== CUSTOM HOOK: useInterval ==================== */

function useInterval(callback: () => void, delay: number | null) {
  const savedCallback = useRef(callback);
  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);
  useEffect(() => {
    if (delay === null) return;
    const id = setInterval(() => savedCallback.current(), delay);
    return () => clearInterval(id);
  }, [delay]);
}

/* ==================== MAIN COMPONENT ==================== */

type Tab = "inbox" | "waiting" | "done";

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
  const [activeTab, setActiveTab] = useState<Tab>("inbox");
  const [inputMode, setInputMode] = useState<"message" | "note">("message");
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successForm, setSuccessForm] = useState({ title: "", description: "", category: "OTHER", resultValue: "" });
  const [savingSuccess, setSavingSuccess] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // ==================== DATA LOADING ====================

  // Status
  useEffect(() => {
    fetch("/api/whatsapp/status")
      .then((r) => (r.ok ? r.json() : null))
      .then(setStatus)
      .catch(() => null);
  }, []);

  // Load chats
  const loadChats = useCallback(
    (silent = false) => {
      if (!silent) setLoadingChats(true);
      fetch("/api/whatsapp/chats")
        .then((r) => (r.ok ? r.json() : { chats: [] }))
        .then((d) => setChats(d.chats || []))
        .catch(() => {})
        .finally(() => {
          if (!silent) setLoadingChats(false);
        });
    },
    []
  );

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  // Poll chats every 15 seconds
  useInterval(() => loadChats(true), 15000);

  // Load messages for selected chat
  const loadMessages = useCallback(
    (silent = false) => {
      if (!selectedChat) return;
      if (!silent) setLoadingMessages(true);
      fetch(
        `/api/whatsapp/messages?remoteJid=${encodeURIComponent(selectedChat.remoteJid)}&page=1`
      )
        .then((r) => (r.ok ? r.json() : { messages: [] }))
        .then((d) => {
          setMessages(d.messages || []);
          setTotalPages(d.pages || 1);
          if (!silent) {
            setTimeout(
              () => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }),
              100
            );
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!silent) setLoadingMessages(false);
        });
    },
    [selectedChat]
  );

  useEffect(() => {
    if (!selectedChat) {
      setMessages([]);
      return;
    }
    setPage(1);
    loadMessages(false);
  }, [selectedChat, loadMessages]);

  // Poll messages every 8 seconds when a chat is selected
  useInterval(() => {
    if (selectedChat) loadMessages(true);
  }, 8000);

  // Load more (older) messages
  function loadMoreMessages() {
    if (!selectedChat || page >= totalPages) return;
    const nextPage = page + 1;
    setPage(nextPage);
    fetch(
      `/api/whatsapp/messages?remoteJid=${encodeURIComponent(selectedChat.remoteJid)}&page=${nextPage}`
    )
      .then((r) => (r.ok ? r.json() : { messages: [] }))
      .then((d) => {
        const older = (d.messages || []).reverse();
        setMessages((prev) => [...older, ...prev]);
      })
      .catch(() => {});
  }

  // ==================== SEND MESSAGE ====================

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!messageText.trim() || !selectedChat || sending) return;
    const text = messageText.trim();
    setMessageText("");
    setSending(true);

    const optimistic: Message = {
      id: `temp-${Date.now()}`,
      keyId: "",
      fromMe: true,
      remoteJid: selectedChat.remoteJid,
      pushName: status?.profileName || "Voce",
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
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number: selectedChat.phone, text, remoteJid: selectedChat.remoteJid }),
      });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) => (m.id === optimistic.id ? { ...m, status: "SERVER_ACK" } : m))
        );
      } else {
        throw new Error("Send failed");
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === optimistic.id ? { ...m, status: "ERROR" } : m))
      );
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  // ==================== SUCCESS CASE ====================

  async function handleCreateSuccessCase() {
    if (!selectedChat?.student || savingSuccess) return;
    setSavingSuccess(true);
    try {
      const res = await fetch("/api/whatsapp/success-case", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: selectedChat.student.id,
          title: successForm.title || `Case de Sucesso - ${selectedChat.student.name}`,
          description: successForm.description || "Case registrado via WhatsApp",
          category: successForm.category,
          resultValue: successForm.resultValue || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        // Update the chat's student with the new success case
        setChats((prev) =>
          prev.map((c) =>
            c.id === selectedChat.id && c.student
              ? { ...c, student: { ...c.student, successCase: { id: data.id, status: data.status } } }
              : c
          )
        );
        if (selectedChat.student) {
          setSelectedChat({
            ...selectedChat,
            student: { ...selectedChat.student, successCase: { id: data.id, status: data.status } },
          });
        }
        setShowSuccessModal(false);
        setSuccessForm({ title: "", description: "", category: "OTHER", resultValue: "" });
      }
    } catch (err) {
      console.error("Error creating success case:", err);
    } finally {
      setSavingSuccess(false);
    }
  }

  // ==================== FILTERS ====================

  const filteredChats = (() => {
    let result = chats;

    // Tab filter
    if (activeTab === "inbox") {
      result = result.filter((c) => (c.unreadCount || 0) > 0 || !c.lastMessageFromMe);
    } else if (activeTab === "waiting") {
      result = result.filter((c) => c.lastMessageFromMe);
    }
    // "done" = all

    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          c.lastMessage.toLowerCase().includes(q)
      );
    }
    return result;
  })();

  const inboxCount = chats.filter((c) => (c.unreadCount || 0) > 0 || !c.lastMessageFromMe).length;

  // ==================== DATE GROUPS ====================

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

  // ==================== RENDER ====================

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      {/* Header */}
      <div className="flex items-center justify-between px-1 py-2">
        <div>
          <h1 className="text-xl font-bold text-neutral-50">WhatsApp</h1>
          <div className="flex items-center gap-2 mt-0.5">
            {status?.connected ? (
              <span className="flex items-center gap-1 text-xs text-success-500">
                <Wifi className="h-3 w-3" /> Conectado — {status.profileName}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-destructive-500">
                <WifiOff className="h-3 w-3" />{" "}
                {status ? "Desconectado" : "Verificando conexao..."}
              </span>
            )}
            {status && (
              <span className="text-[10px] text-neutral-500">
                {status.chatCount} chats · {status.messageCount.toLocaleString("pt-BR")} msgs
              </span>
            )}
            <span className="inline-flex h-1.5 w-1.5 rounded-full bg-success-500 animate-pulse" title="Atualizacao automatica ativa" />
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1.5"
          onClick={() => loadChats()}
        >
          <RefreshCw className="h-3 w-3" /> Atualizar
        </Button>
      </div>

      {/* Main Layout */}
      <div className="flex flex-1 gap-0 min-h-0">
        {/* ==================== CHAT LIST ==================== */}
        <div className="w-[400px] flex-shrink-0 flex flex-col border-r border-neutral-800/60 bg-background-secondary">
          {/* Tabs */}
          <div className="flex border-b border-neutral-800/60">
            {([
              { key: "inbox", label: "Entrada", count: inboxCount },
              { key: "waiting", label: "Esperando", count: 0 },
              { key: "done", label: "Todos", count: 0 },
            ] as { key: Tab; label: string; count: number }[]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex-1 py-2.5 text-xs font-medium transition-colors relative ${
                  activeTab === tab.key
                    ? "text-primary-500"
                    : "text-neutral-400 hover:text-neutral-200"
                }`}
              >
                {tab.label}
                {tab.count > 0 && (
                  <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary-500 px-1 text-[9px] font-bold text-neutral-900">
                    {tab.count}
                  </span>
                )}
                {activeTab === tab.key && (
                  <div className="absolute bottom-0 left-2 right-2 h-0.5 bg-primary-500 rounded-full" />
                )}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="p-2.5 border-b border-neutral-800/40">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
              <Input
                placeholder="Buscar por nome ou telefone..."
                className="pl-8 h-8 text-xs bg-neutral-900/40"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Chat list */}
          <div className="flex-1 overflow-y-auto">
            {loadingChats ? (
              <div className="flex flex-col items-center justify-center py-16">
                <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
                <p className="text-[11px] text-neutral-500 mt-2">Carregando conversas...</p>
              </div>
            ) : filteredChats.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16">
                <MessageCircle className="h-8 w-8 text-neutral-700" />
                <p className="text-xs text-neutral-500 mt-2">Nenhuma conversa</p>
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isSelected = selectedChat?.id === chat.id;
                return (
                  <button
                    key={chat.id}
                    className={`w-full flex items-start gap-2.5 px-3 py-3 text-left transition-all border-b border-neutral-800/20 ${
                      isSelected
                        ? "bg-primary-500/8 border-l-2 border-l-primary-500"
                        : "hover:bg-neutral-800/30 border-l-2 border-l-transparent"
                    }`}
                    onClick={() => setSelectedChat(chat)}
                  >
                    {/* Avatar */}
                    <div className="relative flex-shrink-0">
                      {chat.profilePicUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={chat.profilePicUrl}
                          alt=""
                          className="h-10 w-10 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-800">
                          <User className="h-4.5 w-4.5 text-neutral-500" />
                        </div>
                      )}
                      {/* WhatsApp dot */}
                      <div className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-success-500 border-2 border-background-secondary flex items-center justify-center">
                        <MessageCircle className="h-2 w-2 text-white" />
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-[13px] font-semibold text-neutral-100 truncate">
                          {chat.name}
                        </p>
                        <span className="text-[10px] text-neutral-500 flex-shrink-0">
                          {timeAgo(chat.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        <p className="text-[11px] text-neutral-500 truncate">
                          {chat.lastMessageFromMe && <span className="text-neutral-400">✓ </span>}
                          {chat.lastMessage || "..."}
                        </p>
                        {(chat.unreadCount || 0) > 0 && (
                          <span className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-success-500 px-1 text-[9px] font-bold text-white flex-shrink-0">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                      {/* Tags */}
                      <div className="flex items-center gap-1 mt-1.5">
                        {chat.student && (
                          <Badge
                            variant={
                              chat.student.status === "ACTIVE"
                                ? "success"
                                : chat.student.status === "AT_RISK"
                                ? "danger"
                                : "secondary"
                            }
                            className="text-[8px] py-0 h-4"
                            dot
                          >
                            {chat.student.status === "ACTIVE"
                              ? "Ativo"
                              : chat.student.status === "AT_RISK"
                              ? "Risco"
                              : "Inativo"}
                          </Badge>
                        )}
                        {chat.student?.successCase && (
                          <Badge variant="warning" className="text-[8px] py-0 h-4">
                            <Trophy className="h-2.5 w-2.5 mr-0.5" /> Case
                          </Badge>
                        )}
                        {chat.phone && chat.name !== chat.phone && (
                          <span className="text-[9px] text-neutral-600 truncate">
                            {formatPhone(chat.phone)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* ==================== CHAT WINDOW ==================== */}
        <div className="flex-1 flex flex-col overflow-hidden bg-neutral-950/30 relative">
          {!selectedChat ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <div className="h-20 w-20 rounded-full bg-neutral-800/40 flex items-center justify-center">
                <MessageCircle className="h-10 w-10 text-neutral-700" />
              </div>
              <p className="text-sm text-neutral-400 font-medium">Selecione uma conversa</p>
              <p className="text-xs text-neutral-600">
                Escolha um chat na lista ao lado para visualizar
              </p>
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-800/60 bg-background-secondary/80 backdrop-blur-sm">
                <div className="flex items-center gap-3">
                  {selectedChat.profilePicUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={selectedChat.profilePicUrl}
                      alt=""
                      className="h-10 w-10 rounded-full object-cover ring-2 ring-neutral-800"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-800 ring-2 ring-neutral-700">
                      <User className="h-5 w-5 text-neutral-500" />
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-neutral-100">
                        {selectedChat.name}
                      </p>
                      <Badge variant="secondary" className="text-[9px] py-0 h-4">
                        Suporte
                      </Badge>
                    </div>
                    <p className="text-[11px] text-neutral-500 flex items-center gap-1 mt-0.5">
                      <Phone className="h-2.5 w-2.5" />
                      {formatPhone(selectedChat.phone)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {selectedChat.student && (
                    <>
                      {/* Success case button */}
                      {selectedChat.student.successCase ? (
                        <a
                          href="/success-cases"
                          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium bg-warning-500/15 text-warning-500 border border-warning-500/30 hover:bg-warning-500/25 transition-colors"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          Case de Sucesso
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <button
                          onClick={() => {
                            setSuccessForm({
                              title: `Case de Sucesso - ${selectedChat.student!.name}`,
                              description: "",
                              category: "OTHER",
                              resultValue: "",
                            });
                            setShowSuccessModal(true);
                          }}
                          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium bg-neutral-800/60 text-neutral-300 border border-neutral-700/50 hover:bg-warning-500/15 hover:text-warning-500 hover:border-warning-500/30 transition-colors"
                        >
                          <Star className="h-3.5 w-3.5" />
                          Marcar Case
                        </button>
                      )}
                      <div className="text-right">
                        <Badge
                          variant={
                            selectedChat.student.status === "ACTIVE" ? "success" : "secondary"
                          }
                          dot
                        >
                          {selectedChat.student.status === "ACTIVE"
                            ? "Aluno Ativo"
                            : selectedChat.student.status}
                        </Badge>
                        <p className="text-[10px] text-neutral-500 mt-0.5">
                          {selectedChat.student.email}
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Messages area */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-1">
                {/* Load more */}
                {page < totalPages && (
                  <div className="flex justify-center py-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[11px] text-neutral-400 gap-1"
                      onClick={loadMoreMessages}
                    >
                      <ChevronDown className="h-3 w-3 rotate-180" /> Carregar anteriores
                    </Button>
                  </div>
                )}

                {loadingMessages ? (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex items-center justify-center py-16">
                    <p className="text-xs text-neutral-500">Nenhuma mensagem encontrada</p>
                  </div>
                ) : (
                  dateGroups.map((group) => (
                    <div key={group.date}>
                      {/* Date separator */}
                      <div className="flex items-center justify-center py-3">
                        <span className="rounded-full bg-neutral-800/80 px-3 py-1 text-[10px] font-medium text-neutral-400 shadow-sm">
                          {group.date}
                        </span>
                      </div>

                      {group.messages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex mb-1.5 ${msg.fromMe ? "justify-end" : "justify-start"}`}
                        >
                          {/* Avatar for received messages */}
                          {!msg.fromMe && (
                            <div className="flex-shrink-0 mr-2 mt-auto">
                              {selectedChat.profilePicUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={selectedChat.profilePicUrl}
                                  alt=""
                                  className="h-6 w-6 rounded-full object-cover"
                                />
                              ) : (
                                <div className="h-6 w-6 rounded-full bg-neutral-800 flex items-center justify-center">
                                  <User className="h-3 w-3 text-neutral-500" />
                                </div>
                              )}
                            </div>
                          )}

                          <div
                            className={`max-w-[65%] rounded-2xl px-3.5 py-2 shadow-sm ${
                              msg.fromMe
                                ? "bg-primary-500/12 border border-primary-500/15 rounded-br-md"
                                : "bg-neutral-800/50 border border-neutral-700/30 rounded-bl-md"
                            }`}
                          >
                            {/* Sender name */}
                            {msg.pushName && (
                              <p
                                className={`text-[10px] font-semibold mb-0.5 ${
                                  msg.fromMe ? "text-primary-400" : "text-blue-400"
                                }`}
                              >
                                {msg.pushName}:
                              </p>
                            )}
                            <p className="text-[13px] text-neutral-100 whitespace-pre-wrap break-words leading-relaxed">
                              {msg.text}
                            </p>
                            <div className="flex items-center justify-end gap-1.5 mt-1">
                              <span className="text-[9px] text-neutral-500">
                                {formatTime(msg.timestamp)}
                              </span>
                              {msg.fromMe && msg.status && (
                                <span
                                  className={`text-[9px] ${
                                    msg.status === "READ"
                                      ? "text-primary-400"
                                      : msg.status === "ERROR"
                                      ? "text-destructive-500"
                                      : "text-neutral-500"
                                  }`}
                                >
                                  {msg.status === "READ"
                                    ? "✓✓"
                                    : msg.status === "DELIVERY_ACK"
                                    ? "✓✓"
                                    : msg.status === "SERVER_ACK"
                                    ? "✓"
                                    : msg.status === "PENDING"
                                    ? "⏳"
                                    : msg.status === "ERROR"
                                    ? "✕"
                                    : "✓"}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Avatar for sent messages */}
                          {msg.fromMe && (
                            <div className="flex-shrink-0 ml-2 mt-auto">
                              <div className="h-6 w-6 rounded-full bg-primary-500/20 flex items-center justify-center ring-1 ring-primary-500/30">
                                <span className="text-[9px] font-bold text-primary-500">
                                  {(status?.profileName || "R").charAt(0)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Scroll to bottom FAB */}
              {messages.length > 15 && (
                <button
                  onClick={() =>
                    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="absolute bottom-24 right-6 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-800 border border-neutral-700 shadow-lg hover:bg-neutral-700 transition-colors z-10"
                >
                  <ArrowDown className="h-4 w-4 text-neutral-300" />
                </button>
              )}

              {/* ==================== MESSAGE INPUT ==================== */}
              <div className="border-t border-neutral-800/60 bg-background-secondary/80">
                {/* Input mode tabs + sender */}
                <div className="flex items-center justify-between px-4 py-2 border-b border-neutral-800/30">
                  <div className="flex items-center gap-2">
                    <div className="flex h-5 w-9 items-center rounded-full bg-success-500/20 p-0.5">
                      <div className="h-4 w-4 rounded-full bg-success-500" />
                    </div>
                    <span className="text-xs font-medium text-neutral-300">
                      {status?.profileName || "RegLife Manager"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setInputMode("message")}
                      className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        inputMode === "message"
                          ? "bg-primary-500/15 text-primary-500 border border-primary-500/30"
                          : "text-neutral-400 hover:text-neutral-200"
                      }`}
                    >
                      <MessageCircle className="h-3 w-3" /> Mensagem
                    </button>
                    <button
                      onClick={() => setInputMode("note")}
                      className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        inputMode === "note"
                          ? "bg-warning-500/15 text-warning-500 border border-warning-500/30"
                          : "text-neutral-400 hover:text-neutral-200"
                      }`}
                    >
                      <StickyNote className="h-3 w-3" /> Notas
                    </button>
                  </div>
                </div>

                {/* Text input */}
                <form onSubmit={handleSend} className="px-4 py-3">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Input
                        ref={inputRef}
                        placeholder={
                          inputMode === "message"
                            ? "Digite sua mensagem..."
                            : "Adicionar nota interna..."
                        }
                        className={`h-10 text-sm ${
                          inputMode === "note"
                            ? "border-warning-500/30 bg-warning-500/5"
                            : ""
                        }`}
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        disabled={sending}
                        autoFocus
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={!messageText.trim() || sending}
                      className={`h-10 px-4 gap-1.5 ${
                        inputMode === "note"
                          ? "bg-warning-500 hover:bg-warning-600 text-neutral-900"
                          : ""
                      }`}
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Enviar
                    </Button>
                  </div>

                  {/* Attachment buttons */}
                  <div className="flex items-center gap-1 mt-2">
                    <button
                      type="button"
                      className="flex items-center gap-1 rounded px-2 py-1 text-[10px] text-neutral-500 hover:text-neutral-300 hover:bg-neutral-800/60 transition-colors"
                    >
                      <Paperclip className="h-3 w-3" /> Arquivo
                    </button>
                    <button
                      type="button"
                      className="flex items-center gap-1 rounded px-2 py-1 text-[10px] text-neutral-500 hover:text-neutral-300 hover:bg-neutral-800/60 transition-colors"
                    >
                      <ImageIcon className="h-3 w-3" /> Imagem
                    </button>
                    <button
                      type="button"
                      className="flex items-center gap-1 rounded px-2 py-1 text-[10px] text-neutral-500 hover:text-neutral-300 hover:bg-neutral-800/60 transition-colors"
                    >
                      <FileText className="h-3 w-3" /> Documento
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ==================== SUCCESS CASE MODAL ==================== */}
      {showSuccessModal && selectedChat?.student && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl bg-background-secondary border border-neutral-800 shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-full bg-warning-500/15 flex items-center justify-center">
                  <Trophy className="h-4 w-4 text-warning-500" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-neutral-100">Registrar Case de Sucesso</h3>
                  <p className="text-[11px] text-neutral-500">{selectedChat.student.name}</p>
                </div>
              </div>
              <button
                onClick={() => setShowSuccessModal(false)}
                className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-neutral-800 transition-colors"
              >
                <X className="h-4 w-4 text-neutral-400" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-neutral-400 mb-1 block">Titulo</label>
                <Input
                  className="h-9 text-sm"
                  value={successForm.title}
                  onChange={(e) => setSuccessForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ex: Primeira venda online"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-neutral-400 mb-1 block">Categoria</label>
                <select
                  className="w-full h-9 rounded-md border border-neutral-700 bg-neutral-900 px-3 text-sm text-neutral-100"
                  value={successForm.category}
                  onChange={(e) => setSuccessForm((f) => ({ ...f, category: e.target.value }))}
                >
                  <option value="FIRST_SALE">Primeira Venda</option>
                  <option value="REVENUE_MILESTONE">Marco de Faturamento</option>
                  <option value="CAREER_CHANGE">Mudanca de Carreira</option>
                  <option value="CERTIFICATION">Certificacao</option>
                  <option value="TESTIMONIAL">Depoimento</option>
                  <option value="OTHER">Outro</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-neutral-400 mb-1 block">Resultado (opcional)</label>
                <Input
                  className="h-9 text-sm"
                  value={successForm.resultValue}
                  onChange={(e) => setSuccessForm((f) => ({ ...f, resultValue: e.target.value }))}
                  placeholder="Ex: R$ 10.000, Primeiro cliente, etc."
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-neutral-400 mb-1 block">Descricao</label>
                <textarea
                  className="w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 min-h-[80px] resize-none"
                  value={successForm.description}
                  onChange={(e) => setSuccessForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Descreva o case de sucesso do aluno..."
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 mt-5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSuccessModal(false)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleCreateSuccessCase}
                disabled={savingSuccess || !successForm.title.trim()}
                className="h-9 text-xs gap-1.5 bg-warning-500 hover:bg-warning-600 text-neutral-900"
              >
                {savingSuccess ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Registrar Case
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
