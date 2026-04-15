"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProgressBar, CircularProgress } from "@/components/ui/progress-bar";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Eye,
  MessageCircle,
  Phone,
  Mail,
  X,
  Loader2,
  RefreshCw,
  Users,
  Calendar,
  Download,
} from "lucide-react";

interface Student {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  healthScore: number;
  status: string;
  segment: string;
  progressPercent: number;
  lastAccessAt: string | null;
  csMember: { name: string } | null;
  tags: { tag: { name: string; color: string } }[];
}

const statusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" | "secondary" | "default" }> = {
  ACTIVE: { label: "Ativo", variant: "success" },
  AT_RISK: { label: "Em Risco", variant: "danger" },
  INACTIVE: { label: "Inativo", variant: "secondary" },
  CHURNED: { label: "Churned", variant: "danger" },
  GRADUATED: { label: "Graduado", variant: "default" },
};

const segmentMap: Record<string, string> = {
  ONBOARDING: "Onboarding",
  ADOPTING: "Adocao",
  ENGAGED: "Engajado",
  POWER_USER: "Power User",
  AT_RISK: "Em Risco",
};

function timeAgo(date: string | null) {
  if (!date) return "Nunca";
  const d = new Date(date);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  if (diff < 7) return `${diff} dias`;
  if (diff < 30) return `${Math.floor(diff / 7)} sem`;
  return `${Math.floor(diff / 30)}m atras`;
}

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showSyncMenu, setShowSyncMenu] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [turmaFilter, setTurmaFilter] = useState<string>("");
  const perPage = 20;

  async function handleSync(onlyActive = false) {
    setSyncing(true);
    setSyncResult(null);
    setShowSyncMenu(false);
    try {
      const url = onlyActive ? "/api/sync?onlyActive=true" : "/api/sync";
      const res = await fetch(url, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.success) {
        setSyncResult({ ok: true, msg: data.message });
        setPage(1);
        setSearch("");
        setStatusFilter("ALL");
      } else {
        setSyncResult({ ok: false, msg: `${data.error || "Erro"}: ${data.details || ""}` });
      }
    } catch (err) {
      setSyncResult({ ok: false, msg: `Erro de conexao: ${String(err)}` });
    } finally {
      setSyncing(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        ...(search && { search }),
        ...(statusFilter !== "ALL" && { status: statusFilter }),
        ...(turmaFilter && { turma: turmaFilter }),
      });
      const res = await fetch(`/api/students/export?${params}`);
      if (!res.ok) throw new Error("Falha ao exportar");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const date = new Date().toISOString().slice(0, 10);
      a.download = `alunos_reglife_${date}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // silently ignore — could show toast here
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      limit: String(perPage),
      ...(search && { search }),
      ...(statusFilter !== "ALL" && { status: statusFilter }),
      ...(turmaFilter && { turma: turmaFilter }),
    });

    fetch(`/api/students?${params}`)
      .then((res) => res.json())
      .then((data) => {
        setStudents(data.students || []);
        setTotal(data.total || 0);
      })
      .catch(() => {
        setStudents([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [page, search, statusFilter, turmaFilter, syncing]);

  const totalPages = Math.ceil(total / perPage);

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-neutral-50">Alunos</h1>
          <p className="text-sm text-neutral-500 mt-0.5">{total.toLocaleString("pt-BR")} alunos cadastrados</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={exporting || total === 0}
            className="gap-1.5 h-9 text-xs"
            title={statusFilter !== "ALL" || search ? `Exportar ${total} aluno(s) filtrados` : `Exportar todos os ${total} alunos`}
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting ? "Exportando..." : "Exportar CSV"}
          </Button>
          <div className="relative">
          <div className="flex">
            <Button
              onClick={() => handleSync(false)}
              disabled={syncing}
              className="gap-2 rounded-r-none border-r border-primary-400/30"
            >
              {syncing ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Sincronizando...</>
              ) : (
                <><RefreshCw className="h-4 w-4" /> Sincronizar Curseduca</>
              )}
            </Button>
            <Button
              onClick={() => setShowSyncMenu(!showSyncMenu)}
              disabled={syncing}
              className="rounded-l-none px-2"
              title="Opções de sincronização"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
          </div>
          {showSyncMenu && (
            <div className="absolute right-0 top-full mt-1 z-20 min-w-[220px] rounded-lg border border-neutral-700 bg-background-secondary shadow-xl shadow-black/30">
              <button
                className="w-full flex flex-col items-start px-4 py-3 text-left hover:bg-neutral-800/60 transition-colors"
                onClick={() => handleSync(false)}
              >
                <span className="text-sm font-medium text-neutral-100">Todos os membros</span>
                <span className="text-xs text-neutral-500 mt-0.5">Sincroniza ativos e inativos (~9.500)</span>
              </button>
              <div className="h-px bg-neutral-800" />
              <button
                className="w-full flex flex-col items-start px-4 py-3 text-left hover:bg-neutral-800/60 transition-colors"
                onClick={() => handleSync(true)}
              >
                <span className="text-sm font-medium text-neutral-100">Apenas ativos</span>
                <span className="text-xs text-neutral-500 mt-0.5">Remove inativos, traz só quem está ativo</span>
              </button>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Sync result toast */}
      {syncResult && (
        <div className={`flex items-center gap-3 rounded-lg border px-4 py-2.5 text-xs ${
          syncResult.ok
            ? "bg-success-50 border-success-300/20 text-success-500"
            : "bg-destructive-50 border-destructive-300/20 text-destructive-500"
        }`}>
          <span className="flex-1">{syncResult.msg}</span>
          <button onClick={() => setSyncResult(null)} className="text-neutral-500 hover:text-neutral-300">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
          <Input
            placeholder="Buscar por nome, email ou telefone..."
            className="pl-9 h-8 text-xs"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
        </div>

        {/* Turma filter */}
        <div className="flex items-center gap-1.5">
          {[
            { value: "", label: "Todas turmas" },
            { value: "COMUNIDADE", label: "Comunidade" },
            { value: "COM 3.0", label: "COM 3.0" },
            { value: "COM16", label: "COM16" },
            { value: "Black Friday", label: "Black Friday" },
          ].map((t) => (
            <Button
              key={t.value}
              variant={turmaFilter === t.value ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => { setTurmaFilter(t.value); setPage(1); }}
            >
              {t.label}
            </Button>
          ))}
        </div>

        {/* Status filter */}
        <div className="flex items-center gap-1.5">
          {["ALL", "ACTIVE", "AT_RISK", "INACTIVE", "CHURNED"].map((s) => (
            <Button
              key={s}
              variant={statusFilter === s ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => { setStatusFilter(s); setPage(1); }}
            >
              {s === "ALL" ? "Todos status" : statusMap[s]?.label || s}
            </Button>
          ))}
        </div>
      </div>

      {/* Student Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-800/60">
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Aluno</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Segmento</th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Health</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Progresso</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">CSM</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Acesso</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Acoes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/40">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-6 w-6 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
                      <p className="text-xs text-neutral-500">Carregando alunos...</p>
                    </div>
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Users className="h-10 w-10 text-neutral-700" />
                      <p className="text-sm text-neutral-400">Nenhum aluno encontrado</p>
                      <p className="text-xs text-neutral-600">Sincronize com a Curseduca para importar</p>
                    </div>
                  </td>
                </tr>
              ) : (
                students.map((student) => (
                  <tr key={student.id} className="group transition-colors hover:bg-neutral-800/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-800 text-xs font-semibold text-neutral-300 ring-1 ring-neutral-700/50">
                          {student.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-neutral-100 truncate">{student.name}</p>
                          <p className="text-[11px] text-neutral-500 truncate">{student.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusMap[student.status]?.variant || "secondary"} dot>
                        {statusMap[student.status]?.label || student.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-neutral-400">{segmentMap[student.segment] || student.segment}</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <CircularProgress value={student.healthScore} size={36} strokeWidth={3} />
                    </td>
                    <td className="px-4 py-3 w-36">
                      <ProgressBar value={student.progressPercent} size="sm" />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-neutral-400">{student.csMember?.name || "—"}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[11px] text-neutral-500">{timeAgo(student.lastAccessAt)}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Ver detalhes"
                          onClick={() => setSelectedStudent(student)}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Enviar WhatsApp">
                          <MessageCircle className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-neutral-800/60 px-4 py-3">
            <p className="text-[11px] text-neutral-500">
              {((page - 1) * perPage) + 1}–{Math.min(page * perPage, total)} de {total.toLocaleString("pt-BR")}
            </p>
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setPage(p => p - 1)} disabled={page <= 1}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="text-[11px] text-neutral-400 min-w-[80px] text-center">{page} / {totalPages}</span>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Student Detail Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setSelectedStudent(null)}>
          <div
            className="bg-background-secondary border border-neutral-800/60 rounded-2xl shadow-2xl shadow-black/40 w-full max-w-lg max-h-[85vh] overflow-y-auto m-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal header */}
            <div className="px-6 py-5 border-b border-neutral-800/60">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-500/10 text-sm font-bold text-primary-500 ring-1 ring-primary-500/20">
                    {selectedStudent.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-neutral-50">{selectedStudent.name}</h3>
                    <p className="text-xs text-neutral-500">{selectedStudent.email}</p>
                  </div>
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 -mt-1 -mr-1" onClick={() => setSelectedStudent(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Modal body */}
            <div className="px-6 py-5 space-y-5">
              {/* Status row */}
              <div className="flex items-center gap-2">
                <Badge variant={statusMap[selectedStudent.status]?.variant || "secondary"} dot>
                  {statusMap[selectedStudent.status]?.label || selectedStudent.status}
                </Badge>
                <Badge variant="secondary">{segmentMap[selectedStudent.segment]}</Badge>
                {selectedStudent.lastAccessAt && (
                  <span className="flex items-center gap-1 text-[11px] text-neutral-500 ml-auto">
                    <Calendar className="h-3 w-3" />
                    {timeAgo(selectedStudent.lastAccessAt)}
                  </span>
                )}
              </div>

              {/* Stats grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Health Score</p>
                  <div className="mt-2 flex items-end gap-2">
                    <CircularProgress value={selectedStudent.healthScore} size={48} strokeWidth={4} />
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Progresso</p>
                  <p className="text-2xl font-bold mt-2 text-primary-500">{Math.round(selectedStudent.progressPercent)}%</p>
                  <ProgressBar value={selectedStudent.progressPercent} showLabel={false} size="sm" className="mt-2" />
                </div>
                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Segmento</p>
                  <p className="text-sm font-semibold mt-2 text-neutral-200">{segmentMap[selectedStudent.segment]}</p>
                </div>
                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">CSM</p>
                  <p className="text-sm font-semibold mt-2 text-neutral-200">{selectedStudent.csMember?.name || "Nao atribuido"}</p>
                </div>
              </div>

              {/* Action buttons */}
              {selectedStudent.phone && (
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1 text-xs">
                    <Phone className="h-3.5 w-3.5" /> Ligar
                  </Button>
                  <Button size="sm" className="flex-1 text-xs">
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1 text-xs">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
