"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Bell,
  AlertTriangle,
  MessageCircle,
  ClipboardList,
  Trophy,
  Settings,
  Check,
  CheckCheck,
} from "lucide-react";

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
  student: { name: string; email: string } | null;
  csMember: { name: string };
}

const typeConfig: Record<string, { icon: typeof Bell; color: string; label: string }> = {
  HEALTH_ALERT: { icon: AlertTriangle, color: "text-destructive-500", label: "Health" },
  INCOMING_MESSAGE: { icon: MessageCircle, color: "text-success-600", label: "Mensagem" },
  TASK_ASSIGNED: { icon: ClipboardList, color: "text-primary-500", label: "Tarefa" },
  SUCCESS_ALERT: { icon: Trophy, color: "text-primary-500", label: "Sucesso" },
  SYSTEM: { icon: Settings, color: "text-neutral-400", label: "Sistema" },
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<"ALL" | "UNREAD">("ALL");

  useEffect(() => {
    const params = filter === "UNREAD" ? "?unread=true" : "";
    fetch(`/api/notifications${params}`)
      .then((res) => res.json())
      .then((data) => {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch(() => setNotifications([]));
  }, [filter]);

  async function markAsRead(id: string) {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (error) {
      console.error("Failed to mark notification as read:", error);
    }
  }

  async function markAllRead() {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true, csMemberId: "all" }),
      });
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() }))
      );
      setUnreadCount(0);
    } catch (error) {
      console.error("Failed to mark all as read:", error);
    }
  }

  function formatTimeAgo(date: string) {
    const diff = Date.now() - new Date(date).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return `${minutes}min atras`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h atras`;
    const days = Math.floor(hours / 24);
    return `${days}d atras`;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-neutral-50">Notificacoes</h2>
          <p className="text-neutral-500">
            {unreadCount > 0 ? `${unreadCount} nao lidas` : "Todas lidas"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={filter === "ALL" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("ALL")}
          >
            Todas
          </Button>
          <Button
            variant={filter === "UNREAD" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("UNREAD")}
          >
            Nao lidas ({unreadCount})
          </Button>
          {unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={markAllRead}>
              <CheckCheck className="h-4 w-4" /> Marcar todas como lidas
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {notifications.map((notif) => {
          const config = typeConfig[notif.type] || typeConfig.SYSTEM;
          const Icon = config.icon;
          const isUnread = !notif.readAt;

          return (
            <Card
              key={notif.id}
              className={`transition-colors ${isUnread ? "border-primary-500/30 bg-primary-50/5" : ""}`}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-4">
                  <div className={`mt-1 flex h-10 w-10 items-center justify-center rounded-lg ${
                    isUnread ? "bg-primary-50" : "bg-neutral-800"
                  }`}>
                    <Icon className={`h-5 w-5 ${config.color}`} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className={`font-medium text-sm ${isUnread ? "text-neutral-50" : "text-neutral-300"}`}>
                        {notif.title}
                      </p>
                      <Badge variant="secondary" className="text-[10px]">{config.label}</Badge>
                      {isUnread && (
                        <span className="h-2 w-2 rounded-full bg-primary-500" />
                      )}
                    </div>
                    <p className="text-sm text-neutral-500">{notif.message}</p>
                    {notif.student && (
                      <p className="text-xs text-neutral-600 mt-1">
                        Aluno: {notif.student.name}
                      </p>
                    )}
                    <p className="text-xs text-neutral-600 mt-1">{formatTimeAgo(notif.createdAt)}</p>
                  </div>

                  {isUnread && (
                    <Button variant="ghost" size="sm" onClick={() => markAsRead(notif.id)}>
                      <Check className="h-4 w-4" /> Lida
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}

        {notifications.length === 0 && (
          <Card>
            <CardContent className="p-12 text-center">
              <Bell className="h-12 w-12 text-neutral-700 mx-auto mb-4" />
              <p className="text-neutral-500">
                {filter === "UNREAD" ? "Nenhuma notificacao nao lida." : "Nenhuma notificacao ainda."}
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
