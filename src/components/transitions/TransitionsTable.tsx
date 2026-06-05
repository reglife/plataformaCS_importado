"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";

type Daily = {
  date: string;
  expired: number;
  renewed: number;
  net: number;
  cancelled: number;
  reactivatedFromCancelled: number;
};

type EnrollmentDetail = {
  enrollmentId: string;
  contentName: string;
  memberGroup: string | null;
  changedAt: string;
  expiresAtBefore: string | null;
  expiresAtAfter: string | null;
  daysExpiredBefore: number | null;
};

type StudentGroup = {
  student: { id: string; name: string; email: string; phone: string | null };
  enrollments: EnrollmentDetail[];
};

type DetailsResponse = {
  students: StudentGroup[];
  counts: { students: number; enrollments: number };
};

type DetailsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; data: DetailsResponse }
  | { status: "error"; message: string };

type Props = {
  daily: Daily[];
  includeAll: boolean;
  memberGroup: string | null;
};

const TRANSITION_OPTIONS = [
  { key: "expired",  label: "Expiraram",  fromStatus: "ACTIVE",  toStatus: "EXPIRED" },
  { key: "renewed",  label: "Renovaram",  fromStatus: "EXPIRED", toStatus: "ACTIVE"  },
  { key: "cancelled", label: "Cancelaram", fromStatus: "ACTIVE", toStatus: "CANCELLED" },
  { key: "reactivatedFromCancelled", label: "Reativaram (cancelado)", fromStatus: "CANCELLED", toStatus: "ACTIVE" },
] as const;

function netClass(n: number) {
  if (n > 0) return "text-emerald-400";
  if (n < 0) return "text-red-400";
  return "text-neutral-400";
}

export function TransitionsTable({ daily, includeAll, memberGroup }: Props) {
  // Cada celula expansivel: key = `${date}|${transitionKey}`
  const [open, setOpen] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DetailsState>>({});

  const rowsDesc = [...daily].sort((a, b) => b.date.localeCompare(a.date));

  async function loadDetails(key: string, date: string, fromStatus: string, toStatus: string) {
    setDetails((prev) => ({ ...prev, [key]: { status: "loading" } }));
    try {
      const params = new URLSearchParams({ date, fromStatus, toStatus });
      if (memberGroup) params.set("memberGroup", memberGroup);
      const res = await fetch(`/api/enrollments/transitions/details?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as DetailsResponse;
      setDetails((prev) => ({ ...prev, [key]: { status: "loaded", data } }));
    } catch (err) {
      setDetails((prev) => ({ ...prev, [key]: { status: "error", message: String(err) } }));
    }
  }

  function toggle(date: string, transitionKey: string, fromStatus: string, toStatus: string) {
    const key = `${date}|${transitionKey}`;
    if (open === key) {
      setOpen(null);
      return;
    }
    setOpen(key);
    if (!details[key] || details[key].status === "error") {
      void loadDetails(key, date, fromStatus, toStatus);
    }
  }

  const visibleTransitions = includeAll
    ? TRANSITION_OPTIONS
    : TRANSITION_OPTIONS.filter((t) => t.key === "expired" || t.key === "renewed");

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-800/60 bg-background-secondary">
      <table className="w-full text-sm">
        <thead className="bg-neutral-900/40 text-left text-xs uppercase tracking-wider text-neutral-500">
          <tr>
            <th className="px-4 py-3">Data</th>
            <th className="px-4 py-3 text-right">Expiraram</th>
            <th className="px-4 py-3 text-right">Renovaram</th>
            <th className="px-4 py-3 text-right">Saldo</th>
            {includeAll && <th className="px-4 py-3 text-right">Cancelaram</th>}
            {includeAll && <th className="px-4 py-3 text-right">Reativaram</th>}
          </tr>
        </thead>
        <tbody>
          {rowsDesc.map((row) => (
            <DayRow
              key={row.date}
              row={row}
              includeAll={includeAll}
              open={open}
              details={details}
              visibleTransitions={visibleTransitions}
              onToggle={toggle}
            />
          ))}
          {rowsDesc.length === 0 && (
            <tr>
              <td colSpan={includeAll ? 6 : 4} className="px-4 py-8 text-center text-neutral-500">
                Nenhum dia no periodo.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function DayRow(props: {
  row: Daily;
  includeAll: boolean;
  open: string | null;
  details: Record<string, DetailsState>;
  visibleTransitions: ReadonlyArray<(typeof TRANSITION_OPTIONS)[number]>;
  onToggle: (date: string, transitionKey: string, fromStatus: string, toStatus: string) => void;
}) {
  const { row, includeAll, open, details, visibleTransitions, onToggle } = props;

  function Cell({ value, transitionKey, fromStatus, toStatus, className = "" }: {
    value: number; transitionKey: string; fromStatus: string; toStatus: string; className?: string;
  }) {
    const key = `${row.date}|${transitionKey}`;
    const isOpen = open === key;
    const disabled = value === 0;
    return (
      <td className={`px-4 py-3 text-right ${className}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggle(row.date, transitionKey, fromStatus, toStatus)}
          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono tabular-nums ${
            disabled
              ? "cursor-default text-neutral-600"
              : "text-neutral-200 hover:bg-neutral-800/60"
          } ${isOpen ? "bg-neutral-800/60" : ""}`}
        >
          {!disabled && (isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
          {value}
        </button>
      </td>
    );
  }

  const openKey = open?.startsWith(`${row.date}|`) ? open : null;
  const openDetail = openKey ? details[openKey] : null;
  const openTransitionLabel = openKey
    ? visibleTransitions.find((t) => `${row.date}|${t.key}` === openKey)?.label
    : null;

  return (
    <>
      <tr className="border-t border-neutral-800/60">
        <td className="px-4 py-3 text-neutral-300">
          {format(parseISO(row.date), "dd/MM/yyyy")}
        </td>
        <Cell value={row.expired}  transitionKey="expired"  fromStatus="ACTIVE"  toStatus="EXPIRED" />
        <Cell value={row.renewed}  transitionKey="renewed"  fromStatus="EXPIRED" toStatus="ACTIVE"  />
        <td className={`px-4 py-3 text-right font-mono tabular-nums ${netClass(row.net)}`}>
          {row.net > 0 ? "+" : ""}{row.net}
        </td>
        {includeAll && <Cell value={row.cancelled} transitionKey="cancelled" fromStatus="ACTIVE" toStatus="CANCELLED" />}
        {includeAll && <Cell value={row.reactivatedFromCancelled} transitionKey="reactivatedFromCancelled" fromStatus="CANCELLED" toStatus="ACTIVE" />}
      </tr>
      {openKey && (
        <tr className="border-t border-neutral-800/40 bg-neutral-900/40">
          <td colSpan={includeAll ? 6 : 4} className="px-4 py-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
              {openTransitionLabel} em {format(parseISO(row.date), "dd/MM/yyyy")}
            </p>
            <DetailList state={openDetail} />
          </td>
        </tr>
      )}
    </>
  );
}

function DetailList({ state }: { state: DetailsState | null }) {
  if (!state || state.status === "loading") return <p className="text-xs text-neutral-500">Carregando...</p>;
  if (state.status === "error") return <p className="text-xs text-red-400">Erro: {state.message}</p>;
  if (state.status === "idle") return null;

  const { students, counts } = state.data;
  if (students.length === 0) return <p className="text-xs text-neutral-500">Sem alunos.</p>;

  return (
    <div>
      <p className="mb-2 text-[11px] text-neutral-500">
        {counts.students} aluno{counts.students === 1 ? "" : "s"} · {counts.enrollments} matricula{counts.enrollments === 1 ? "" : "s"}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-neutral-500">
            <tr>
              <th className="px-2 py-1 text-left w-8"></th>
              <th className="px-2 py-1 text-left">Aluno</th>
              <th className="px-2 py-1 text-left">Contato</th>
              <th className="px-2 py-1 text-left">Turma(s)</th>
              <th className="px-2 py-1 text-right">Matriculas</th>
              <th className="px-2 py-1"></th>
            </tr>
          </thead>
          <tbody>
            {students.map((sg) => (
              <StudentRow key={sg.student.id} group={sg} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StudentRow({ group }: { group: StudentGroup }) {
  const [expanded, setExpanded] = useState(false);
  const { student, enrollments } = group;
  const canExpand = enrollments.length > 0;

  // Turmas distintas (memberGroup) das matriculas do aluno nesta transicao.
  // Tipicamente 1, mas pode ter mais se o aluno tem matriculas em turmas diferentes.
  const uniqueTurmas = Array.from(
    new Set(enrollments.map((e) => e.memberGroup).filter((g): g is string => !!g))
  );
  const turmasLabel = uniqueTurmas.length === 0 ? "-" : uniqueTurmas.join(", ");

  return (
    <>
      <tr className="border-t border-neutral-800/40 text-neutral-300">
        <td className="px-2 py-1.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            disabled={!canExpand}
            className={`inline-flex h-5 w-5 items-center justify-center rounded ${
              canExpand ? "hover:bg-neutral-800/60" : "opacity-30"
            }`}
            aria-label={expanded ? "Recolher matriculas" : "Expandir matriculas"}
          >
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        </td>
        <td className="px-2 py-1.5 font-medium">{student.name}</td>
        <td className="px-2 py-1.5 text-neutral-400">{student.phone ?? student.email ?? "-"}</td>
        <td className="px-2 py-1.5 text-neutral-400" title={uniqueTurmas.join(" · ")}>
          {turmasLabel}
        </td>
        <td className="px-2 py-1.5 text-right tabular-nums">{enrollments.length}</td>
        <td className="px-2 py-1.5">
          <a
            href={`/students/${student.id}`}
            className="inline-flex items-center gap-1 text-primary-500 hover:underline"
          >
            perfil <ExternalLink className="h-3 w-3" />
          </a>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-neutral-950/50">
          <td></td>
          <td colSpan={5} className="px-2 py-2">
            <table className="w-full text-[11px]">
              <thead className="text-neutral-600">
                <tr>
                  <th className="px-2 py-0.5 text-left">Curso</th>
                  <th className="px-2 py-0.5 text-left">Turma</th>
                  <th className="px-2 py-0.5 text-left">Nova expiracao</th>
                  <th className="px-2 py-0.5 text-right">Dias expirado</th>
                </tr>
              </thead>
              <tbody>
                {enrollments.map((e) => (
                  <tr key={e.enrollmentId} className="border-t border-neutral-800/30 text-neutral-400">
                    <td className="px-2 py-1">{e.contentName}</td>
                    <td className="px-2 py-1">{e.memberGroup ?? "-"}</td>
                    <td className="px-2 py-1">
                      {e.expiresAtAfter ? format(parseISO(e.expiresAtAfter), "dd/MM/yyyy") : "-"}
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums">
                      {e.daysExpiredBefore ?? "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </>
  );
}
