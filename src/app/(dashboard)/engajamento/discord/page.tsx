"use client";

import { useEffect, useState } from "react";
import {
  Users,
  MessageSquare,
  Hash,
  TrendingUp,
  Activity,
  Loader2,
  WifiOff,
  AlertCircle,
  Crown,
  Circle,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

interface DiscordStats {
  connected: boolean;
  guild: {
    id: string;
    name: string;
    iconUrl: string | null;
    memberCount: number;
    onlineCount: number;
    channelCount: number;
    boostLevel: number;
  } | null;
  channels: DiscordChannel[];
  recentActivity: DiscordMessage[];
  topMembers: DiscordMember[];
  dailyMessages: { date: string; count: number }[];
  error?: string;
  warning?: string;
  channelErrors?: Record<string, string>;
}

interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  messageCount: number;
  lastActivity: string | null;
}

interface DiscordMessage {
  id: string;
  content: string;
  author: string;
  authorAvatar: string | null;
  channelName: string;
  threadName?: string;
  timestamp: string;
}

interface DiscordMember {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  messageCount: number;
  joinedAt: string;
  roles: string[];
}

function MetricCard({
  icon: Icon,
  label,
  value,
  sub,
  color = "primary",
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  color?: "primary" | "success" | "warning" | "blue";
}) {
  const colors = {
    primary: "text-primary-500 bg-primary-500/10",
    success: "text-success-500 bg-success-500/10",
    warning: "text-warning-500 bg-warning-500/10",
    blue: "text-blue-400 bg-blue-400/10",
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">{label}</p>
          <p className="text-2xl font-bold text-neutral-100 mt-1">
            {typeof value === "number" ? value.toLocaleString("pt-BR") : value}
          </p>
          {sub && <p className="text-[11px] text-neutral-500 mt-0.5">{sub}</p>}
        </div>
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${colors[color]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

function timeAgo(dateStr: string) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return "agora";
  if (diff < 3600) return `${Math.floor(diff / 60)}m atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  return `${Math.floor(diff / 86400)}d atrás`;
}

export default function DiscordPage() {
  const [stats, setStats] = useState<DiscordStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/discord/stats")
      .then((r) => (r.ok ? r.json() : { connected: false, error: "Erro ao carregar" }))
      .then(setStats)
      .catch(() => setStats({ connected: false, guild: null, channels: [], recentActivity: [], topMembers: [], dailyMessages: [], error: "Falha na conexão" }))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
      </div>
    );
  }

  // Not configured yet
  if (!stats?.connected && !stats?.guild) {
    return (
      <div className="max-w-lg mx-auto mt-12">
        <div className="rounded-2xl border border-neutral-800 bg-background-secondary p-8 text-center">
          <div className="h-16 w-16 rounded-2xl bg-[#5865F2]/15 flex items-center justify-center mx-auto mb-4">
            <svg className="h-8 w-8 text-[#5865F2]" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.014.043.031.056a19.9 19.9 0 0 0 5.993 3.03.077.077 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z"/>
            </svg>
          </div>
          <h3 className="text-base font-semibold text-neutral-100 mb-2">Discord não configurado</h3>
          <p className="text-sm text-neutral-500 mb-4 leading-relaxed">
            Para conectar ao servidor Discord da COMUNIDADE, configure as variáveis de ambiente:
          </p>
          <div className="text-left rounded-lg bg-neutral-900 border border-neutral-800 p-4 text-[11px] font-mono text-neutral-400 space-y-1 mb-4">
            <p><span className="text-primary-400">DISCORD_BOT_TOKEN</span>=seu_bot_token</p>
            <p><span className="text-primary-400">DISCORD_GUILD_ID</span>=id_do_servidor</p>
          </div>
          <p className="text-[11px] text-neutral-600">
            {stats?.error && `Erro: ${stats.error}`}
          </p>
        </div>
      </div>
    );
  }

  const { guild, channels, recentActivity, topMembers, warning, channelErrors } = stats!;

  return (
    <div className="space-y-6 pb-6">
      {/* Warning: canal sem permissão */}
      {warning && (
        <div className="flex items-start gap-3 rounded-xl border border-warning-500/30 bg-warning-500/8 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-warning-400">{warning}</p>
            {channelErrors && (
              <div className="mt-1.5 space-y-1">
                {Object.entries(channelErrors).map(([id, err]) => (
                  <p key={id} className="text-[11px] text-neutral-500 font-mono">
                    Canal <span className="text-warning-500">{id}</span>: {err.replace("Error: Discord API ", "HTTP ")}
                  </p>
                ))}
              </div>
            )}
            <p className="text-[11px] text-neutral-500 mt-2">
              No Discord: clique com botão direito no canal → <strong>Editar Canal</strong> → <strong>Permissões</strong> → adicione o bot com <strong>Ver canal</strong> + <strong>Ver histórico de mensagens</strong>
            </p>
          </div>
        </div>
      )}

      {/* Server info banner */}
      {guild && (
        <div className="flex items-center gap-4 rounded-xl border border-[#5865F2]/20 bg-[#5865F2]/5 px-5 py-4">
          {guild.iconUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={guild.iconUrl} alt={guild.name} className="h-12 w-12 rounded-full" />
          ) : (
            <div className="h-12 w-12 rounded-full bg-[#5865F2]/20 flex items-center justify-center">
              <svg className="h-6 w-6 text-[#5865F2]" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.014.043.031.056a19.9 19.9 0 0 0 5.993 3.03.077.077 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z"/>
              </svg>
            </div>
          )}
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-neutral-100">{guild.name}</h2>
              {guild.boostLevel > 0 && (
                <Badge variant="secondary" className="text-[9px]">
                  Boost {guild.boostLevel}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-3 mt-0.5">
              <span className="flex items-center gap-1 text-[11px] text-success-500">
                <Circle className="h-1.5 w-1.5 fill-success-500" />
                {guild.onlineCount.toLocaleString("pt-BR")} online
              </span>
              <span className="text-[11px] text-neutral-500">
                {guild.memberCount.toLocaleString("pt-BR")} membros
              </span>
              <span className="text-[11px] text-neutral-500">
                {guild.channelCount} canais
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/engajamento/discord/automacoes"
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium bg-warning-500/15 text-warning-500 border border-warning-500/30 hover:bg-warning-500/25 transition-colors"
            >
              <Zap className="h-3.5 w-3.5" /> Automações WhatsApp
            </Link>
            <div className="flex items-center gap-1.5 text-[11px] text-success-500">
              <div className="h-1.5 w-1.5 rounded-full bg-success-500 animate-pulse" />
              Conectado
            </div>
          </div>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-4 gap-4">
        <MetricCard
          icon={Users}
          label="Total Membros"
          value={guild?.memberCount || 0}
          color="blue"
        />
        <MetricCard
          icon={Activity}
          label="Online Agora"
          value={guild?.onlineCount || 0}
          sub={`${guild ? Math.round((guild.onlineCount / guild.memberCount) * 100) : 0}% do total`}
          color="success"
        />
        <MetricCard
          icon={Hash}
          label="Canais Ativos"
          value={channels.filter((c) => c.messageCount > 0).length}
          sub={`de ${channels.length} canais`}
          color="primary"
        />
        <MetricCard
          icon={MessageSquare}
          label="Msgs (7 dias)"
          value={stats!.dailyMessages.reduce((a, b) => a + b.count, 0)}
          color="warning"
        />
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Canais mais ativos */}
        <div className="col-span-1">
          <Card className="p-4 h-full">
            <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-3">
              Canais Mais Ativos
            </h3>
            {channels.length === 0 ? (
              <p className="text-xs text-neutral-600 py-4 text-center">Nenhum canal disponível</p>
            ) : (
              <div className="space-y-2">
                {channels
                  .sort((a, b) => b.messageCount - a.messageCount)
                  .slice(0, 8)
                  .map((ch) => (
                    <div key={ch.id} className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <Hash className="h-3 w-3 text-neutral-500 flex-shrink-0" />
                        <span className="text-xs text-neutral-300 truncate">{ch.name}</span>
                      </div>
                      <span className="text-[10px] text-neutral-500 flex-shrink-0 ml-2">
                        {ch.messageCount.toLocaleString("pt-BR")}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </Card>
        </div>

        {/* Atividade recente */}
        <div className="col-span-2">
          <Card className="p-4 h-full">
            <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-3">
              Atividade Recente
            </h3>
            {recentActivity.length === 0 ? (
              <p className="text-xs text-neutral-600 py-4 text-center">Nenhuma mensagem recente</p>
            ) : (
              <div className="space-y-3">
                {recentActivity.slice(0, 8).map((msg) => (
                  <div key={msg.id} className="flex items-start gap-2.5">
                    {msg.authorAvatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={msg.authorAvatar}
                        alt=""
                        className="h-7 w-7 rounded-full flex-shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="h-7 w-7 rounded-full bg-neutral-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-[9px] font-bold text-neutral-400">
                          {msg.author.charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-neutral-200">{msg.author}</span>
                        <span className="text-[9px] text-neutral-600">em</span>
                        <span className="text-[9px] text-neutral-500 flex items-center gap-0.5">
                          <Hash className="h-2.5 w-2.5" />{msg.channelName}
                          {msg.threadName && (
                            <span className="text-neutral-600"> › <span className="text-neutral-400">{msg.threadName}</span></span>
                          )}
                        </span>
                        <span className="text-[9px] text-neutral-600 ml-auto flex-shrink-0">
                          {timeAgo(msg.timestamp)}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">{msg.content}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Top membros */}
      {topMembers.length > 0 && (
        <Card className="p-4">
          <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-3">
            Membros Mais Ativos (7 dias)
          </h3>
          <div className="grid grid-cols-5 gap-3">
            {topMembers.slice(0, 10).map((member, i) => (
              <div key={member.id} className="flex items-center gap-2.5 rounded-lg border border-neutral-800/60 bg-neutral-900/40 px-3 py-2">
                <div className="relative flex-shrink-0">
                  {member.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={member.avatar} alt="" className="h-8 w-8 rounded-full" />
                  ) : (
                    <div className="h-8 w-8 rounded-full bg-neutral-800 flex items-center justify-center">
                      <span className="text-xs font-bold text-neutral-400">
                        {member.displayName.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  {i < 3 && (
                    <div className="absolute -top-1 -right-1 h-4 w-4 rounded-full flex items-center justify-center bg-background-secondary border border-neutral-800">
                      <span className="text-[8px]">{i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉"}</span>
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-neutral-200 truncate">{member.displayName}</p>
                  <p className="text-[10px] text-neutral-500">{member.messageCount} msgs</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
