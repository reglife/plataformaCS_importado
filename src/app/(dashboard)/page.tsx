"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CircularProgress } from "@/components/ui/progress-bar";
import {
  Users,
  UserCheck,
  AlertTriangle,
  Trophy,
  TrendingUp,
  Clock,
  MessageCircle,
  Target,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
  X,
  Check,
  ChevronDown,
  UserX,
} from "lucide-react";

interface Turma {
  name: string;
  totalStudents: number;
  activeStudents: number;
}

interface DashboardData {
  totalStudents: number;
  activeStudents: number;
  inactiveStudents: number;
  atRiskStudents: number;
  churnedStudents: number;
  filteredStudents: number | null;
  filterActive: boolean;
  successCases: number;
  pendingTasks: number;
  avgHealthScore: number;
  messagesToday: number;
  teamPerformance: {
    name: string;
    students: number;
    tasksCompleted: number;
    avgHealth: number;
  }[];
  recentAlerts: {
    id: string;
    studentName: string;
    type: string;
    message: string;
    createdAt: string;
  }[];
}

const defaultData: DashboardData = {
  totalStudents: 0,
  activeStudents: 0,
  inactiveStudents: 0,
  atRiskStudents: 0,
  churnedStudents: 0,
  filteredStudents: null,
  filterActive: false,
  successCases: 0,
  pendingTasks: 0,
  avgHealthScore: 0,
  messagesToday: 0,
  teamPerformance: [],
  recentAlerts: [],
};

const situationOptions = [
  { value: "ACTIVE", label: "Em andamento" },
  { value: "CANCELLED", label: "Cancelado" },
  { value: "EXPIRED", label: "Expirado" },
];

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData>(defaultData);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter state
  const [selectedTurmas, setSelectedTurmas] = useState<string[]>([]);
  const [selectedSituation, setSelectedSituation] = useState<string>("");
  const [showTurmaDropdown, setShowTurmaDropdown] = useState(false);
  const [turmaSearch, setTurmaSearch] = useState("");

  // Load turmas on mount
  useEffect(() => {
    fetch("/api/turmas")
      .then((res) => res.ok ? res.json() : { turmas: [] })
      .then((d) => setTurmas(d.turmas || []))
      .catch(() => setTurmas([]));
  }, []);

  // Load dashboard data (reactive to filters)
  const loadDashboard = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedTurmas.length > 0) {
      params.set("turmas", selectedTurmas.join(","));
    }
    if (selectedSituation) {
      params.set("situation", selectedSituation);
    }
    const qs = params.toString();
    fetch(`/api/dashboard${qs ? `?${qs}` : ""}`)
      .then((res) => res.ok ? res.json() : defaultData)
      .then(setData)
      .catch(() => setData(defaultData))
      .finally(() => setLoading(false));
  }, [selectedTurmas, selectedSituation]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const hasFilters = selectedTurmas.length > 0 || !!selectedSituation;

  function toggleTurma(name: string) {
    setSelectedTurmas((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  }

  function selectComunidade() {
    const comunidadeNames = turmas
      .filter((t) =>
        t.name.startsWith("COM") ||
        t.name.toLowerCase().includes("black friday")
      )
      .map((t) => t.name);
    setSelectedTurmas(comunidadeNames);
  }

  function clearFilters() {
    setSelectedTurmas([]);
    setSelectedSituation("");
  }

  const filteredTurmas = turmaSearch
    ? turmas.filter((t) => t.name.toLowerCase().includes(turmaSearch.toLowerCase()))
    : turmas;

  // Determine the highlight number
  const highlightCount = data.filteredStudents !== null ? data.filteredStudents : data.activeStudents;

  const stats = [
    {
      label: "Total de Alunos",
      value: data.totalStudents.toLocaleString("pt-BR"),
      icon: Users,
      color: "text-primary-500",
      bg: "bg-primary-500/10",
      ring: "ring-primary-500/20",
    },
    {
      label: hasFilters ? "Alunos (Filtro)" : "Ativos",
      value: highlightCount.toLocaleString("pt-BR"),
      icon: UserCheck,
      color: "text-success-500",
      bg: "bg-success-500/10",
      ring: "ring-success-500/20",
      trend: data.totalStudents > 0 ? `${Math.round((highlightCount / data.totalStudents) * 100)}%` : null,
      trendUp: true,
    },
    {
      label: "Inativos",
      value: data.inactiveStudents.toLocaleString("pt-BR"),
      icon: UserX,
      color: "text-neutral-400",
      bg: "bg-neutral-500/10",
      ring: "ring-neutral-500/20",
      trend: data.totalStudents > 0 ? `${Math.round((data.inactiveStudents / data.totalStudents) * 100)}%` : null,
      trendUp: false,
    },
    {
      label: "Em Risco",
      value: data.atRiskStudents.toLocaleString("pt-BR"),
      icon: AlertTriangle,
      color: "text-destructive-500",
      bg: "bg-destructive-500/10",
      ring: "ring-destructive-500/20",
      trend: data.totalStudents > 0 ? `${Math.round((data.atRiskStudents / data.totalStudents) * 100)}%` : null,
      trendUp: false,
    },
  ];

  const secondaryStats = [
    { label: "Health Score Medio", value: `${data.avgHealthScore}`, icon: TrendingUp, color: "text-success-500" },
    { label: "Tarefas Pendentes", value: data.pendingTasks.toLocaleString("pt-BR"), icon: Clock, color: "text-warning-500" },
    { label: "Mensagens Hoje", value: data.messagesToday.toLocaleString("pt-BR"), icon: MessageCircle, color: "text-primary-500" },
    { label: "Casos de Sucesso", value: data.successCases.toLocaleString("pt-BR"), icon: Trophy, color: "text-primary-500" },
  ];

  if (loading && data.totalStudents === 0) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
          <p className="text-sm text-neutral-500">Carregando dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-neutral-50">Dashboard</h1>
          <p className="text-sm text-neutral-500 mt-0.5">Visao geral da gestao de CS - Comunidade RegLife</p>
        </div>
        {loading && (
          <div className="h-5 w-5 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
        )}
      </div>

      {/* ==================== FILTER BAR ==================== */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-neutral-500">
              <Filter className="h-3.5 w-3.5" />
              <span className="font-medium">Filtros:</span>
            </div>

            {/* Turma Selector */}
            <div className="relative">
              <Button
                variant={selectedTurmas.length > 0 ? "default" : "outline"}
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => setShowTurmaDropdown(!showTurmaDropdown)}
              >
                Turmas
                {selectedTurmas.length > 0 && (
                  <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/20 px-1 text-[10px] font-bold">
                    {selectedTurmas.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3" />
              </Button>

              {showTurmaDropdown && (
                <>
                  {/* Backdrop */}
                  <div className="fixed inset-0 z-30" onClick={() => setShowTurmaDropdown(false)} />

                  <div className="absolute left-0 top-full mt-1 z-40 w-[380px] rounded-lg border border-neutral-700 bg-background-secondary shadow-xl shadow-black/40">
                    {/* Search */}
                    <div className="p-2 border-b border-neutral-800/60">
                      <input
                        type="text"
                        placeholder="Buscar turma..."
                        className="w-full rounded-md border border-neutral-700 bg-neutral-900/60 px-3 py-1.5 text-xs text-neutral-200 placeholder-neutral-500 outline-none focus:border-primary-500/50"
                        value={turmaSearch}
                        onChange={(e) => setTurmaSearch(e.target.value)}
                        autoFocus
                      />
                    </div>

                    {/* Quick actions */}
                    <div className="flex items-center gap-1 px-2 py-1.5 border-b border-neutral-800/60">
                      <button
                        className="text-[10px] font-medium text-primary-500 hover:text-primary-400 px-2 py-1 rounded hover:bg-primary-500/10 transition-colors"
                        onClick={selectComunidade}
                      >
                        Selecionar Comunidade
                      </button>
                      <span className="text-neutral-700">|</span>
                      <button
                        className="text-[10px] font-medium text-primary-500 hover:text-primary-400 px-2 py-1 rounded hover:bg-primary-500/10 transition-colors"
                        onClick={() => setSelectedTurmas(turmas.map((t) => t.name))}
                      >
                        Todas
                      </button>
                      <span className="text-neutral-700">|</span>
                      <button
                        className="text-[10px] font-medium text-neutral-400 hover:text-neutral-300 px-2 py-1 rounded hover:bg-neutral-800/60 transition-colors"
                        onClick={() => setSelectedTurmas([])}
                      >
                        Limpar
                      </button>
                    </div>

                    {/* Turma list */}
                    <div className="max-h-[320px] overflow-y-auto py-1">
                      {filteredTurmas.length === 0 ? (
                        <p className="px-3 py-4 text-xs text-neutral-500 text-center">
                          {turmas.length === 0 ? "Nenhuma turma encontrada. Sincronize primeiro." : "Nenhuma turma corresponde a busca."}
                        </p>
                      ) : (
                        filteredTurmas.map((turma) => {
                          const isSelected = selectedTurmas.includes(turma.name);
                          return (
                            <button
                              key={turma.name}
                              className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-neutral-800/60 transition-colors"
                              onClick={() => toggleTurma(turma.name)}
                            >
                              <div className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                                isSelected
                                  ? "border-primary-500 bg-primary-500"
                                  : "border-neutral-600 bg-transparent"
                              }`}>
                                {isSelected && <Check className="h-2.5 w-2.5 text-neutral-900" />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs text-neutral-200 truncate">{turma.name}</p>
                              </div>
                              <div className="flex items-center gap-2 text-[10px] text-neutral-500 flex-shrink-0">
                                <span className="text-success-500 font-medium">{turma.activeStudents}</span>
                                <span>/</span>
                                <span>{turma.totalStudents}</span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Footer */}
                    <div className="border-t border-neutral-800/60 p-2 flex justify-end">
                      <Button size="sm" className="h-7 text-[11px]" onClick={() => setShowTurmaDropdown(false)}>
                        Aplicar
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Situation selector */}
            <div className="flex items-center gap-1">
              <Button
                variant={!selectedSituation ? "default" : "ghost"}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setSelectedSituation("")}
              >
                Todas situacoes
              </Button>
              {situationOptions.map((opt) => (
                <Button
                  key={opt.value}
                  variant={selectedSituation === opt.value ? "default" : "ghost"}
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setSelectedSituation(opt.value)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>

            {/* Active filter indicator */}
            {hasFilters && (
              <div className="flex items-center gap-2 ml-auto">
                {selectedTurmas.length > 0 && (
                  <Badge variant="default" className="text-[10px]">
                    {selectedTurmas.length} turma{selectedTurmas.length > 1 ? "s" : ""}
                  </Badge>
                )}
                {selectedSituation && (
                  <Badge variant="success" className="text-[10px]">
                    {situationOptions.find((o) => o.value === selectedSituation)?.label}
                  </Badge>
                )}
                <button
                  onClick={clearFilters}
                  className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-neutral-200 transition-colors"
                >
                  <X className="h-3 w-3" />
                  Limpar
                </button>
              </div>
            )}
          </div>

          {/* Selected turmas pills */}
          {selectedTurmas.length > 0 && selectedTurmas.length <= 8 && (
            <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-neutral-800/40">
              {selectedTurmas.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-full bg-primary-500/10 border border-primary-500/20 px-2.5 py-0.5 text-[10px] font-medium text-primary-500"
                >
                  {name}
                  <button onClick={() => toggleTurma(name)} className="hover:text-primary-300 transition-colors">
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ==================== KPI CARDS ==================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((stat) => (
          <Card key={stat.label} hover>
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-neutral-500">{stat.label}</p>
                  <p className="text-2xl font-bold text-neutral-50 tracking-tight">{stat.value}</p>
                  {stat.trend && (
                    <div className={`flex items-center gap-1 text-[11px] font-medium ${stat.trendUp ? "text-success-500" : "text-destructive-500"}`}>
                      {stat.trendUp ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {stat.trend} do total
                    </div>
                  )}
                </div>
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${stat.bg} ring-1 ${stat.ring}`}>
                  <stat.icon className={`h-5 w-5 ${stat.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Secondary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {secondaryStats.map((stat) => (
          <div key={stat.label} className="flex items-center gap-3 rounded-xl border border-neutral-800/40 bg-background-secondary/50 px-4 py-3">
            <stat.icon className={`h-4 w-4 ${stat.color}`} />
            <div>
              <p className="text-[11px] text-neutral-500">{stat.label}</p>
              <p className="text-sm font-semibold text-neutral-200">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ==================== MAIN CONTENT ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Team Performance */}
        <div className="lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>Performance do Time</CardTitle>
            </CardHeader>
            <CardContent>
              {data.teamPerformance.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-neutral-500">
                  <UserCheck className="h-8 w-8 mb-2 text-neutral-600" />
                  <p className="text-sm">Nenhum CSM cadastrado</p>
                  <p className="text-xs text-neutral-600 mt-1">Adicione membros em Time CS</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.teamPerformance.map((member) => (
                    <div
                      key={member.name}
                      className="flex items-center justify-between rounded-lg bg-neutral-900/50 border border-neutral-800/40 px-4 py-3 transition-colors hover:bg-neutral-900/80"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-500/10 text-xs font-bold text-primary-500">
                          {member.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-neutral-100">{member.name}</p>
                          <p className="text-[11px] text-neutral-500">{member.students} alunos</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-5">
                        <div className="text-right">
                          <p className="text-sm font-semibold text-neutral-200">{member.tasksCompleted}</p>
                          <p className="text-[10px] text-neutral-500">tarefas</p>
                        </div>
                        <CircularProgress value={member.avgHealth} size={40} strokeWidth={3} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Recent Alerts */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Alertas Recentes</CardTitle>
            </CardHeader>
            <CardContent>
              {data.recentAlerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-neutral-500">
                  <AlertTriangle className="h-8 w-8 mb-2 text-neutral-600" />
                  <p className="text-sm">Nenhum alerta</p>
                  <p className="text-xs text-neutral-600 mt-1">Sincronize para gerar alertas</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {data.recentAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="flex items-start gap-3 rounded-lg bg-neutral-900/50 border border-neutral-800/40 px-3.5 py-3 transition-colors hover:bg-neutral-900/80"
                    >
                      <div className={`mt-1.5 h-2 w-2 rounded-full flex-shrink-0 ${
                        alert.type === "AT_RISK" ? "bg-destructive-500 shadow-sm shadow-destructive-500/50" :
                        alert.type === "LOW_PROGRESS" ? "bg-warning-500 shadow-sm shadow-warning-500/50" :
                        "bg-success-500 shadow-sm shadow-success-500/50"
                      }`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-neutral-200 truncate">{alert.studentName}</p>
                        <p className="text-[11px] text-neutral-500 mt-0.5">{alert.message}</p>
                      </div>
                      <Badge
                        variant={
                          alert.type === "AT_RISK" ? "danger" :
                          alert.type === "LOW_PROGRESS" ? "warning" : "success"
                        }
                        dot
                      >
                        {alert.type === "AT_RISK" ? "Risco" :
                         alert.type === "LOW_PROGRESS" ? "Atencao" : "Sucesso"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
