"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  MessageCircle,
  Send,
  Search,
  Image,
  FileText,
  Mic,
  Layout,
  User,
  Phone,
} from "lucide-react";

interface Chat {
  id: string;
  studentName: string;
  studentEmail: string;
  phone: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

interface ChatMessage {
  id: string;
  content: string;
  type: string;
  direction: string;
  sentAt: string;
  csMemberName?: string;
}

export default function MessagesPage() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [templates, setTemplates] = useState<{ id: string; name: string; content: string }[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);

  useEffect(() => {
    fetch("/api/messages/chats")
      .then((res) => res.json())
      .then((data) => setChats(data.chats || []))
      .catch(() => setChats([]));

    fetch("/api/messages/templates")
      .then((res) => res.json())
      .then((data) => setTemplates(data.templates || []))
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (selectedChat) {
      fetch(`/api/messages?chatId=${selectedChat.id}`)
        .then((res) => res.json())
        .then((data) => setMessages(data.messages || []))
        .catch(() => setMessages([]));
    }
  }, [selectedChat]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!newMessage.trim() || !selectedChat) return;

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: selectedChat.id,
          message: newMessage,
          type: "TEXT",
        }),
      });
      if (res.ok) {
        const sent = await res.json();
        setMessages((prev) => [...prev, sent]);
        setNewMessage("");
      }
    } catch (error) {
      console.error("Failed to send message:", error);
    }
  }

  const filteredChats = chats.filter(
    (c) =>
      c.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.includes(searchTerm)
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-neutral-50">WhatsApp</h2>
        <p className="text-neutral-500">Central de mensagens via Clint</p>
      </div>

      <div className="grid grid-cols-12 gap-4 h-[calc(100vh-220px)]">
        {/* Chat List */}
        <div className="col-span-4 flex flex-col border border-neutral-800 rounded-xl bg-background-secondary overflow-hidden">
          <div className="p-3 border-b border-neutral-800">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
              <Input
                placeholder="Buscar conversa..."
                className="pl-10"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {filteredChats.map((chat) => (
              <button
                key={chat.id}
                className={`w-full flex items-center gap-3 p-3 hover:bg-neutral-800 transition-colors border-b border-neutral-800 text-left ${
                  selectedChat?.id === chat.id ? "bg-neutral-800" : ""
                }`}
                onClick={() => setSelectedChat(chat)}
              >
                <div className="h-10 w-10 rounded-full bg-success-50 flex items-center justify-center flex-shrink-0">
                  <User className="h-5 w-5 text-success-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-sm text-neutral-200 truncate">{chat.studentName}</p>
                    {chat.unreadCount > 0 && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success-600 text-[10px] text-white">
                        {chat.unreadCount}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 truncate">{chat.lastMessage}</p>
                </div>
              </button>
            ))}
            {filteredChats.length === 0 && (
              <div className="p-8 text-center text-neutral-600 text-sm">
                Nenhuma conversa encontrada
              </div>
            )}
          </div>
        </div>

        {/* Chat Window */}
        <div className="col-span-8 flex flex-col border border-neutral-800 rounded-xl bg-background-secondary overflow-hidden">
          {selectedChat ? (
            <>
              <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-success-50 flex items-center justify-center">
                    <User className="h-5 w-5 text-success-600" />
                  </div>
                  <div>
                    <p className="font-medium text-neutral-100">{selectedChat.studentName}</p>
                    <p className="text-sm text-neutral-500 flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {selectedChat.phone}
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => setShowTemplates(!showTemplates)}>
                  <Layout className="h-4 w-4" /> Templates
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-neutral-900/50">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.direction === "OUTBOUND" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[70%] rounded-lg px-4 py-2 ${
                        msg.direction === "OUTBOUND"
                          ? "bg-success-50 text-success-800 border border-success-200/20"
                          : "bg-neutral-800 text-neutral-200 border border-neutral-700"
                      }`}
                    >
                      {msg.csMemberName && msg.direction === "OUTBOUND" && (
                        <p className="text-xs font-medium text-success-600 mb-1">{msg.csMemberName}</p>
                      )}
                      <p className="text-sm">{msg.content}</p>
                      <p className="text-[10px] opacity-60 mt-1 text-right">
                        {new Date(msg.sentAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                ))}
                {messages.length === 0 && (
                  <div className="text-center text-neutral-600 text-sm py-12">
                    Nenhuma mensagem ainda
                  </div>
                )}
              </div>

              {showTemplates && templates.length > 0 && (
                <div className="border-t border-neutral-800 p-3 bg-neutral-900 max-h-48 overflow-y-auto">
                  <p className="text-xs font-medium text-neutral-500 mb-2">Templates HSM:</p>
                  <div className="space-y-1">
                    {templates.map((t) => (
                      <button
                        key={t.id}
                        className="w-full text-left p-2 rounded hover:bg-neutral-800 text-sm"
                        onClick={() => { setNewMessage(t.content); setShowTemplates(false); }}
                      >
                        <p className="font-medium text-neutral-200">{t.name}</p>
                        <p className="text-xs text-neutral-500 truncate">{t.content}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleSend} className="p-3 border-t border-neutral-800 flex items-center gap-2">
                <Button type="button" variant="ghost" size="icon"><Image className="h-5 w-5 text-neutral-500" /></Button>
                <Button type="button" variant="ghost" size="icon"><FileText className="h-5 w-5 text-neutral-500" /></Button>
                <Button type="button" variant="ghost" size="icon"><Mic className="h-5 w-5 text-neutral-500" /></Button>
                <Input
                  placeholder="Digite uma mensagem..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit" size="icon" disabled={!newMessage.trim()}>
                  <Send className="h-5 w-5" />
                </Button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-neutral-600">
              <div className="text-center">
                <MessageCircle className="h-16 w-16 mx-auto mb-4 opacity-30" />
                <p>Selecione uma conversa para comecar</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
