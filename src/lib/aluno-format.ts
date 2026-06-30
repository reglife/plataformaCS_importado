import type { AlunoEstado } from "@/lib/aluno-db";

export type BadgeVariant = "default" | "success" | "warning" | "danger" | "secondary";

export const FASE_LABEL: Record<string, string> = {
  sem_data: "Sem data",
  ativacao: "Ativação",
  rotina: "Rotina",
  acompanhamento: "Acompanhamento",
  consolidacao: "Consolidação",
  pos_onboarding: "Pós-onboarding",
};

export const FASE_ORDER = ["ativacao", "rotina", "acompanhamento", "consolidacao", "pos_onboarding"];

export const FASE_VARIANT: Record<string, BadgeVariant> = {
  sem_data: "secondary",
  ativacao: "default",
  rotina: "default",
  acompanhamento: "warning",
  consolidacao: "success",
  pos_onboarding: "secondary",
};

export const ATENDIMENTO_LABEL: Record<string, string> = {
  eve: "Evê (IA)",
  humano: "Humano",
  ok: "OK",
};

export const ATENDIMENTO_VARIANT: Record<string, BadgeVariant> = {
  eve: "default",
  humano: "warning",
  ok: "success",
};

export const STUDENT_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Ativo",
  AT_RISK: "Em Risco",
  INACTIVE: "Inativo",
  CHURNED: "Churned",
  GRADUATED: "Graduado",
};

export const STUDENT_STATUS_VARIANT: Record<string, BadgeVariant> = {
  ACTIVE: "success",
  AT_RISK: "danger",
  INACTIVE: "secondary",
  CHURNED: "danger",
  GRADUATED: "default",
};

export function faseLabel(fase: string): string {
  return FASE_LABEL[fase] ?? fase;
}

export function atendimentoLabel(status: string): string {
  return ATENDIMENTO_LABEL[status] ?? status;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function fmtUsd(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

export function fmtInt(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("pt-BR");
}

export function fmtPct(n: number | null): string {
  if (n == null) return "—";
  return `${Math.round(n)}%`;
}

export function initials(name: string | null): string {
  if (!name) return "??";
  return name.trim().split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

export function waLink(whatsapp: string | null): string | null {
  if (!whatsapp) return null;
  const digits = whatsapp.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}

export function flagCount(a: AlunoEstado): number {
  return (a.flag_risco ? 1 : 0) + (a.flag_forms_pendente ? 1 : 0) + (a.flag_alto_potencial ? 1 : 0);
}
