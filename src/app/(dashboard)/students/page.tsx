"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  Eye,
  MessageCircle,
  Phone,
  Mail,
  X,
  Loader2,
  RefreshCw,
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

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const perPage = 20;

  async function handleSync() {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.success) {
        setSyncResult(`✅ ${data.message}`);
        // Refresh student list
        setPage(1);
        setSearch("");
        setStatusFilter("ALL");
      } else {
        setSyncResult(`❌ ${data.error || "Erro desconhecido"}: ${data.details || ""}`);
      }
    } catch (err) {
      setSyncResult(`❌ Erro de conexão: ${String(err)}`);
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      limit: String(perPage),
      ...(search && { search }),
      ...(statusFilter !== "ALL" && { status: statusFilter }),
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
  }, [page, search, statusFilter]);

  const totalPages = Math.ceil(total / perPage);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-neutral-50">Alunos</h2>
          <p className="text-neutral-500">{total.toLocaleString("pt-BR")} alunos cadastrados</p>
        </div>
        <Button onClick={handleSync} disabled={syncing}>
          {syncing ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Sincronizando...</>
          ) : (
            <><RefreshCw className="h-4 w-4" /> Sincronizar Curseduca</>
          )}
        </Button>
      </div>

      {syncResult && (
        <Card>
          <CardContent className="p-4">
            <p className={`text-sm ${syncResult.startsWith("✅") ? "text-success-600" : "text-destructive-500"}`}>
              {syncResult}
            </p>
            <button className="text-xs text-neutral-500 mt-1 hover:text-neutral-300" onClick={() => setSyncResult(null)}>
              Fechar
            </button>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
              <Input
                placeholder="Buscar por nome, email ou telefone..."
                className="pl-10"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-neutral-500" />
              {["ALL", "ACTIVE", "AT_RISK", "INACTIVE", "CHURNED"].map((s) => (
                <Button
                  key={s}
                  variant={statusFilter === s ? "default" : "outline"}
                  size="sm"
                  onClick={() => { setStatusFilter(s); setPage(1); }}
                >
                  {s === "ALL" ? "Todos" : statusMap[s]?.label || s}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Student Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-800 bg-neutral-900">
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Aluno</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Segmento</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Health Score</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Progresso</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">CSM</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Acoes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-neutral-500">
                      Carregando...
                    </td>
                  </tr>
                ) : students.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-neutral-500">
                      Nenhum aluno encontrado. Sincronize com a Curseduca para importar.
                    </td>
                  </tr>
                ) : (
                  students.map((student) => (
                    <tr key={student.id} className="hover:bg-neutral-900/50 transition-colors">
                      <td className="px-4 py-3">
                        <div>
                          <p className="font-medium text-neutral-100">{student.name}</p>
                          <p className="text-sm text-neutral-500">{student.email}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusMap[student.status]?.variant || "secondary"}>
                          {statusMap[student.status]?.label || student.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-400">
                        {segmentMap[student.segment] || student.segment}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-sm font-semibold ${
                          student.healthScore >= 80 ? "text-success-600" :
                          student.healthScore >= 60 ? "text-primary-500" :
                          student.healthScore >= 40 ? "text-primary-700" : "text-destructive-500"
                        }`}>
                          {student.healthScore}
                        </span>
                      </td>
                      <td className="px-4 py-3 w-40">
                        <ProgressBar value={student.progressPercent} />
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-400">
                        {student.csMember?.name || "Sem CSM"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" title="Ver detalhes"
                            onClick={() => setSelectedStudent(student)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" title="Enviar WhatsApp">
                            <MessageCircle className="h-4 w-4" />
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
            <div className="flex items-center justify-between border-t border-neutral-800 px-4 py-3">
              <p className="text-sm text-neutral-500">
                Mostrando {((page - 1) * perPage) + 1} a {Math.min(page * perPage, total)} de {total}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page <= 1}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm text-neutral-400">Pagina {page} de {totalPages}</span>
                <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Student Detail Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setSelectedStudent(null)}>
          <div className="bg-background-secondary border border-neutral-800 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-neutral-800">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-neutral-50">{selectedStudent.name}</h3>
                  <p className="text-neutral-500">{selectedStudent.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={statusMap[selectedStudent.status]?.variant || "secondary"}>
                    {statusMap[selectedStudent.status]?.label || selectedStudent.status}
                  </Badge>
                  <Button variant="ghost" size="icon" onClick={() => setSelectedStudent(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
                  <p className="text-sm text-neutral-500">Health Score</p>
                  <p className={`text-3xl font-bold mt-1 ${
                    selectedStudent.healthScore >= 80 ? "text-success-600" :
                    selectedStudent.healthScore >= 60 ? "text-primary-500" : "text-destructive-500"
                  }`}>{selectedStudent.healthScore}</p>
                </div>
                <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
                  <p className="text-sm text-neutral-500">Progresso</p>
                  <p className="text-3xl font-bold mt-1 text-primary-500">{Math.round(selectedStudent.progressPercent)}%</p>
                </div>
                <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
                  <p className="text-sm text-neutral-500">Segmento</p>
                  <p className="text-lg font-semibold mt-1 text-neutral-200">{segmentMap[selectedStudent.segment]}</p>
                </div>
                <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
                  <p className="text-sm text-neutral-500">CSM Responsavel</p>
                  <p className="text-lg font-semibold mt-1 text-neutral-200">{selectedStudent.csMember?.name || "Nao atribuido"}</p>
                </div>
              </div>
              {selectedStudent.phone && (
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1">
                    <Phone className="h-4 w-4" /> Ligar
                  </Button>
                  <Button className="flex-1">
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </Button>
                  <Button variant="outline" className="flex-1">
                    <Mail className="h-4 w-4" /> Email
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
