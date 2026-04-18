"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Zap,
  Plus,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Play,
  Loader2,
  CheckCircle,
  XCircle,
  Phone,
  MessageSquare,
  Hash,
  Clock,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Info,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";

interface AutomationLog {
  id: string;
  discordAuthor: string;
  discordContent: string;
  threadName: string | null;
  phoneExtracted: string | null;
  whatsappSent: boolean;
  sentAt: string | null;
  error: string | null;
  createdAt: string;
}

interface Automation {
  id: string;
  name: string;
  channelId: string;
  channelName: string | null;
  isActive: boolean;
  triggerKeyword: string | null;
  whatsappTemplate: string;
  lastMessageId: string | null;
  createdAt: string;
  logs: AutomationLog[];
  _count: { logs: number };
}

const TEMPLATE_EXAMPLES = [
  "Olá {{autor}}! Vi seu post no Discord e quero te parabenizar pelo resultado! 🎉",
  "Oi {{autor}}, tudo bem? Vi sua mensagem em #{{canal}} e gostaria de conversar mais sobre isso!",
  "{{autor}}, sua conquista no Discord foi incrível! Vamos documentar isso como um case de sucesso?",
];

function timeAgo(dateStr: string) {
  const d = new Date(dateStr);
  const diff = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diff < 60) return "agora";
  if (diff < 3600) return `${Math.floor(diff / 60)}m atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  return `${Math.floor(diff / 86400)}d atrás`;
}

export default function AutomacoesPage() {
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    channelId: process.env.NEXT_PUBLIC_DISCORD_CHANNEL_IDS || "",
    channelName: "blogs-desafios",
    triggerKeyword: "",
    whatsappTemplate: TEMPLATE_EXAMPLES[0],
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/discord/automations");
    if (res.ok) {
      const d = await res.json();
      setAutomations(d.automations || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSave() {
    if (!form.name || !form.channelId || !form.whatsappTemplate) return;
    setSaving(true);
    const res = await fetch("/api/discord/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      await load();
      setShowForm(false);
      setForm({ name: "", channelId: "", channelName: "", triggerKeyword: "", whatsappTemplate: TEMPLATE_EXAMPLES[0] });
    }
    setSaving(false);
  }

  async function handleToggle(id: string, current: boolean) {
    await fetch("/api/discord/automations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isActive: !current }),
    });
    setAutomations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, isActive: !current } : a))
    );
  }

  async function handleDelete(id: string) {
    if (!confirm("Remover esta automação e todos os seus logs?")) return;
    await fetch(`/api/discord/automations?id=${id}`, { method: "DELETE" });
    setAutomations((prev) => prev.filter((a) => a.id !== id));
  }

  async function handleRun() {
    setRunning(true);
    setRunResult(null);
    const res = await fetch("/api/discord/process", { method: "POST" });
    const data = await res.json();
    setRunResult(data);
    setRunning(false);
    await load(); // reload logs
  }

  return (
    <div className="space-y-5 pb-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/engajamento/discord"
            className="flex items-center gap-1 text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors"
          >
            <ArrowLeft className="h-3 w-3" /> Discord
          </Link>
          <div>
            <h2 className="text-base font-bold text-neutral-100 flex items-center gap-2">
              <Zap className="h-4 w-4 text-warning-500" />
              Automações Discord → WhatsApp
            </h2>
            <p className="text-[11px] text-neutral-500">
              Quando uma mensagem chegar no Discord, dispara WhatsApp automaticamente
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={handleRun}
            disabled={running}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Processar agora
          </Button>
          <Button
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => setShowForm(true)}
          >
            <Plus className="h-3.5 w-3.5" /> Nova automação
          </Button>
        </div>
      </div>

      {/* Resultado do processamento */}
      {runResult && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${
          runResult.error
            ? "border-destructive-500/30 bg-destructive-500/8 text-destructive-400"
            : "border-success-500/30 bg-success-500/8 text-success-400"
        }`}>
          {runResult.error ? (
            <p>Erro: {runResult.error}</p>
          ) : (
            <div className="flex items-center gap-4">
              <span className="font-medium">✓ Processado</span>
              <span className="text-neutral-400">
                {runResult.results?.reduce((a: number, r: any) => a + r.newMessages, 0) || 0} mensagens novas
              </span>
              <span className="text-neutral-400">
                {runResult.totalDispatched || 0} WhatsApp disparados
              </span>
              {runResult.results?.flatMap((r: any) => r.errors).filter(Boolean).length > 0 && (
                <span className="text-warning-400">
                  {runResult.results.flatMap((r: any) => r.errors).filter(Boolean).length} erros
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Como funciona */}
      <div className="rounded-xl border border-neutral-800/60 bg-neutral-900/40 px-4 py-3">
        <div className="flex items-start gap-3">
          <Info className="h-4 w-4 text-primary-500 flex-shrink-0 mt-0.5" />
          <div className="text-[11px] text-neutral-400 space-y-1">
            <p className="font-semibold text-neutral-300">Como funciona</p>
            <p>
              1. O sistema verifica mensagens novas no canal do Discord configurado
              (a cada vez que você clicar "Processar agora" ou via polling automático)
            </p>
            <p>
              2. A mensagem precisa conter um <strong className="text-neutral-200">número de telefone brasileiro</strong> para o disparo ser feito.
              Formatos aceitos: <code className="text-primary-400">5519998371312</code>, <code className="text-primary-400">19998371312</code>, <code className="text-primary-400">(19) 9 9837-1312</code>
            </p>
            <p>
              3. O template suporta variáveis: <code className="text-warning-400">{"{{autor}}"}</code> <code className="text-warning-400">{"{{conteudo}}"}</code> <code className="text-warning-400">{"{{canal}}"}</code> <code className="text-warning-400">{"{{thread}}"}</code> <code className="text-warning-400">{"{{telefone}}"}</code>
            </p>
          </div>
        </div>
      </div>

      {/* Formulário de nova automação */}
      {showForm && (
        <Card className="p-5 border-primary-500/20">
          <h3 className="text-sm font-semibold text-neutral-100 mb-4 flex items-center gap-2">
            <Plus className="h-4 w-4 text-primary-500" /> Nova Automação
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-medium text-neutral-400 mb-1 block">Nome da automação *</label>
              <Input
                className="h-9 text-sm"
                placeholder="Ex: Disparo para novos posts"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-neutral-400 mb-1 block">ID do canal Discord *</label>
              <Input
                className="h-9 text-sm font-mono text-xs"
                placeholder="1284126419428966511"
                value={form.channelId}
                onChange={(e) => setForm((f) => ({ ...f, channelId: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-neutral-400 mb-1 block">Nome do canal (exibição)</label>
              <Input
                className="h-9 text-sm"
                placeholder="blogs-desafios"
                value={form.channelName}
                onChange={(e) => setForm((f) => ({ ...f, channelName: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-neutral-400 mb-1 block">
                Palavra-chave gatilho{" "}
                <span className="text-neutral-600">(opcional — vazio = todas as msgs)</span>
              </label>
              <Input
                className="h-9 text-sm"
                placeholder="Ex: resultado, conquista, venda"
                value={form.triggerKeyword}
                onChange={(e) => setForm((f) => ({ ...f, triggerKeyword: e.target.value }))}
              />
            </div>
            <div className="col-span-2">
              <label className="text-[11px] font-medium text-neutral-400 mb-1 block">
                Template da mensagem WhatsApp *
              </label>
              <textarea
                className="w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 min-h-[80px] resize-none"
                placeholder="Olá {{autor}}! Vi seu post no Discord..."
                value={form.whatsappTemplate}
                onChange={(e) => setForm((f) => ({ ...f, whatsappTemplate: e.target.value }))}
              />
              <div className="flex gap-1.5 mt-1.5 flex-wrap">
                {TEMPLATE_EXAMPLES.map((t, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, whatsappTemplate: t }))}
                    className="text-[10px] rounded px-2 py-0.5 bg-neutral-800 text-neutral-400 hover:bg-neutral-700 hover:text-neutral-200 transition-colors"
                  >
                    Exemplo {i + 1}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" size="sm" onClick={() => setShowForm(false)} className="h-8 text-xs">
              Cancelar
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={handleSave}
              disabled={saving || !form.name || !form.channelId || !form.whatsappTemplate}
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Criar automação
            </Button>
          </div>
        </Card>
      )}

      {/* Lista de automações */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
        </div>
      ) : automations.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="h-14 w-14 rounded-2xl bg-warning-500/10 flex items-center justify-center mb-3">
            <Zap className="h-7 w-7 text-warning-500" />
          </div>
          <p className="text-sm font-medium text-neutral-300">Nenhuma automação criada</p>
          <p className="text-xs text-neutral-500 mt-1">
            Clique em "Nova automação" para começar
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {automations.map((auto) => (
            <Card key={auto.id} className={`overflow-hidden ${!auto.isActive ? "opacity-60" : ""}`}>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      auto.isActive ? "bg-warning-500/15" : "bg-neutral-800"
                    }`}>
                      <Zap className={`h-4.5 w-4.5 ${auto.isActive ? "text-warning-500" : "text-neutral-500"}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-neutral-100">{auto.name}</p>
                        <Badge variant={auto.isActive ? "success" : "secondary"} className="text-[9px]">
                          {auto.isActive ? "Ativa" : "Inativa"}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <span className="flex items-center gap-1 text-[11px] text-neutral-500">
                          <Hash className="h-3 w-3" />
                          {auto.channelName || auto.channelId}
                        </span>
                        {auto.triggerKeyword && (
                          <span className="flex items-center gap-1 text-[11px] text-neutral-500">
                            <Zap className="h-3 w-3" /> gatilho: "{auto.triggerKeyword}"
                          </span>
                        )}
                        <span className="flex items-center gap-1 text-[11px] text-neutral-500">
                          <MessageSquare className="h-3 w-3" />
                          {auto._count.logs} disparos registrados
                        </span>
                      </div>
                      <div className="mt-1.5 rounded bg-neutral-900/60 border border-neutral-800/60 px-2.5 py-1.5">
                        <p className="text-[11px] text-neutral-400 italic">"{auto.whatsappTemplate.slice(0, 100)}{auto.whatsappTemplate.length > 100 ? "..." : ""}"</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      onClick={() => handleToggle(auto.id, auto.isActive)}
                      className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] text-neutral-400 hover:bg-neutral-800 transition-colors"
                      title={auto.isActive ? "Desativar" : "Ativar"}
                    >
                      {auto.isActive ? (
                        <ToggleRight className="h-4 w-4 text-success-500" />
                      ) : (
                        <ToggleLeft className="h-4 w-4 text-neutral-600" />
                      )}
                    </button>
                    <button
                      onClick={() => handleDelete(auto.id)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-neutral-600 hover:text-destructive-500 hover:bg-destructive-500/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setExpandedLogs(expandedLogs === auto.id ? null : auto.id)}
                      className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] text-neutral-400 hover:bg-neutral-800 transition-colors"
                    >
                      Logs {expandedLogs === auto.id ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Logs expandidos */}
              {expandedLogs === auto.id && (
                <div className="border-t border-neutral-800/60 bg-neutral-950/40 px-4 py-3">
                  <p className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wide mb-2">
                    Últimos registros
                  </p>
                  {auto.logs.length === 0 ? (
                    <p className="text-[11px] text-neutral-600 py-2">Nenhum registro ainda</p>
                  ) : (
                    <div className="space-y-2">
                      {auto.logs.map((log) => (
                        <div key={log.id} className="flex items-start gap-2.5 py-1.5 border-b border-neutral-800/30 last:border-0">
                          <div className={`h-5 w-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                            log.whatsappSent ? "bg-success-500/15" : "bg-destructive-500/15"
                          }`}>
                            {log.whatsappSent ? (
                              <CheckCircle className="h-3 w-3 text-success-500" />
                            ) : (
                              <XCircle className="h-3 w-3 text-destructive-500" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-semibold text-neutral-300">{log.discordAuthor}</span>
                              {log.threadName && (
                                <span className="text-[9px] text-neutral-600">em {log.threadName}</span>
                              )}
                              {log.phoneExtracted && (
                                <span className="flex items-center gap-0.5 text-[10px] text-primary-400">
                                  <Phone className="h-2.5 w-2.5" />{log.phoneExtracted}
                                </span>
                              )}
                              <span className="text-[9px] text-neutral-600 ml-auto">{timeAgo(log.createdAt)}</span>
                            </div>
                            <p className="text-[10px] text-neutral-500 truncate mt-0.5">{log.discordContent}</p>
                            {log.error && (
                              <p className="text-[10px] text-destructive-400 mt-0.5">{log.error}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
