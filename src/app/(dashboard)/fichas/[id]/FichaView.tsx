import Link from "next/link";
import type { AlunoEstado, AlunoSnapshot } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  ArrowLeft, MessageCircle, Mail, AlertTriangle, Clock, Star, CheckCircle2,
} from "lucide-react";
import { EvolutionChart } from "./EvolutionChart";
import {
  FASE_ORDER, faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT,
  fmtUsd, fmtInt, fmtPct, fmtDate, initials, waLink,
} from "../shared";

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "success" }) {
  return (
    <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
      <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-bold mt-2 tabular-nums ${tone === "danger" ? "text-destructive-500" : tone === "success" ? "text-success-500" : "text-neutral-100"}`}>{value}</p>
      {sub && <p className="text-[11px] text-neutral-500 mt-0.5">{sub}</p>}
    </div>
  );
}

export function FichaView({ aluno, snapshots }: { aluno: AlunoEstado; snapshots: AlunoSnapshot[] }) {
  const wa = waLink(aluno.whatsapp);
  const faseIdx = FASE_ORDER.indexOf(aluno.fase);

  return (
    <div className="space-y-5 pb-6">
      {/* Voltar */}
      <Link href="/fichas" className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-300">
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar pra Fichas
      </Link>

      {/* Cabeçalho */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-500/10 text-base font-bold text-primary-500 ring-1 ring-primary-500/20">
              {initials(aluno.nome)}
            </div>
            <div>
              <h1 className="text-xl font-bold text-neutral-50">{aluno.nome ?? "Sem nome"}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={FASE_VARIANT[aluno.fase] ?? "secondary"}>{faseLabel(aluno.fase)}</Badge>
                <Badge variant={ATENDIMENTO_VARIANT[aluno.status_atendimento] ?? "secondary"} dot>
                  {atendimentoLabel(aluno.status_atendimento)}
                </Badge>
                {aluno.responsavel_humano && (
                  <span className="text-[11px] text-neutral-500">resp. {aluno.responsavel_humano}</span>
                )}
                {aluno.dias_desde_compra != null && (
                  <span className="text-[11px] text-neutral-500">· {aluno.dias_desde_compra} dias desde a compra</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer"
                 className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500/10 px-3 py-2 text-xs font-medium text-primary-500 ring-1 ring-primary-500/20 hover:bg-primary-500/20">
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            )}
            {aluno.email && (
              <a href={`mailto:${aluno.email}`}
                 className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800/60 px-3 py-2 text-xs font-medium text-neutral-300 ring-1 ring-neutral-700/50 hover:bg-neutral-800">
                <Mail className="h-3.5 w-3.5" /> Email
              </a>
            )}
          </div>
        </div>
      </Card>

      {/* Régua de 90 dias */}
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Régua de 90 dias</p>
        {aluno.fase === "sem_data" ? (
          <p className="text-xs text-neutral-500">Sem data de compra registrada — régua indisponível.</p>
        ) : (
          <div className="flex items-center gap-1">
            {FASE_ORDER.map((f, i) => {
              const done = faseIdx >= 0 && i <= faseIdx;
              const current = i === faseIdx;
              return (
                <div key={f} className="flex-1">
                  <div className={`h-1.5 rounded-full ${done ? "bg-primary-500" : "bg-neutral-800"}`} />
                  <p className={`mt-2 text-[11px] ${current ? "text-primary-500 font-semibold" : done ? "text-neutral-300" : "text-neutral-600"}`}>
                    {faseLabel(f)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-neutral-500">
          <span>Compra: <span className="text-neutral-300">{fmtDate(aluno.data_compra)}</span></span>
          <span>Ingresso: <span className="text-neutral-300">{fmtDate(aluno.data_ingresso)}</span></span>
        </div>
      </Card>

      {/* Alertas / Flags */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <FlagCard active={aluno.flag_risco} icon={<AlertTriangle className="h-4 w-4" />} tone="danger"
          title="Em risco" desc="Volume/profit/treinos abaixo do esperado." />
        <FlagCard active={aluno.flag_forms_pendente} icon={<Clock className="h-4 w-4" />} tone="warning"
          title="Forms pendente" desc={`Status: ${aluno.forms_status} · ${aluno.resgate_forms_toques} toque(s) de resgate.`} />
        <FlagCard active={aluno.flag_alto_potencial} icon={<Star className="h-4 w-4" />} tone="success"
          title="Alto potencial" desc="Plano em dia e profit subindo vs. quinzena anterior." />
      </div>

      {/* Sinais de performance */}
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Sinais de performance</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Profit recente" value={fmtUsd(aluno.profit_recente)}
            tone={aluno.profit_recente != null && aluno.profit_recente < 0 ? "danger" : aluno.profit_recente != null && aluno.profit_recente > 0 ? "success" : undefined} />
          <Stat label="Volume" value={fmtInt(aluno.volume_recente)} />
          <Stat label="Treinos" value={fmtInt(aluno.volume_treinos)} />
          <Stat label="Plano" value={fmtPct(aluno.pct_plano)}
            sub={`${fmtInt(aluno.spots_concluidos)}/${fmtInt(aluno.spots_total)} spots`} />
        </div>
        <div className="mt-4">
          <ProgressBar value={aluno.pct_plano ?? 0} size="md" />
        </div>
        <p className="mt-3 text-[11px] text-neutral-500">Sinais atualizados em: <span className="text-neutral-400">{fmtDate(aluno.sinais_atualizado_em)}</span></p>
      </Card>

      {/* Evolução quinzenal */}
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Evolução quinzenal</p>
        <EvolutionChart snapshots={snapshots} />
      </Card>

      {/* Atendimento + chaves */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Atendimento</p>
          <dl className="space-y-2 text-xs">
            <Row k="Status" v={atendimentoLabel(aluno.status_atendimento)} />
            <Row k="Responsável" v={aluno.responsavel_humano ?? "—"} />
            <Row k="Último check-in" v={fmtDate(aluno.ultimo_checkin_em)} />
            <Row k="Próximo check-in" v={fmtDate(aluno.proximo_checkin_em)} />
            <Row k="Último resgate" v={fmtDate(aluno.ultimo_resgate_em)} />
          </dl>
        </Card>
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Chaves de costura</p>
          <dl className="space-y-2 text-xs">
            <Row k="Curseduca ID" v={aluno.curseduca_id ?? "—"} mono />
            <Row k="SharkScope nick" v={aluno.sharkscope_nick ?? "—"} mono />
            <Row k="RegLife Sim ID" v={aluno.reglifesim_id ?? "—"} mono />
            <Row k="WhatsApp" v={aluno.whatsapp ?? "—"} mono />
          </dl>
        </Card>
      </div>
    </div>
  );
}

function FlagCard({ active, icon, tone, title, desc }: {
  active: boolean; icon: React.ReactNode; tone: "danger" | "warning" | "success"; title: string; desc: string;
}) {
  const toneCls = active
    ? tone === "danger"
      ? "border-destructive-300/30 bg-destructive-50 text-destructive-500"
      : tone === "warning"
      ? "border-warning-300/30 bg-warning-50 text-warning-500"
      : "border-success-300/30 bg-success-50 text-success-500"
    : "border-neutral-800/40 bg-neutral-900/40 text-neutral-600";
  return (
    <div className={`rounded-xl border p-4 ${toneCls}`}>
      <div className="flex items-center gap-2">
        {active ? icon : <CheckCircle2 className="h-4 w-4" />}
        <p className="text-sm font-semibold">{title}</p>
        {!active && <span className="ml-auto text-[10px] uppercase tracking-wide">ok</span>}
      </div>
      <p className={`mt-1.5 text-[11px] ${active ? "opacity-90" : "text-neutral-600"}`}>{active ? desc : "Sem alerta."}</p>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-neutral-500">{k}</dt>
      <dd className={`text-neutral-300 ${mono ? "font-mono text-[11px]" : ""}`}>{v}</dd>
    </div>
  );
}
