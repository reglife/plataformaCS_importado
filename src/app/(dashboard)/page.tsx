"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
} from "lucide-react";

interface DashboardData {
  totalStudents: number;
  activeStudents: number;
  atRiskStudents: number;
  churnedStudents: number;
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
  atRiskStudents: 0,
  churnedStudents: 0,
  successCases: 0,
  pendingTasks: 0,
  avgHealthScore: 0,
  messagesToday: 0,
  teamPerformance: [],
  recentAlerts: [],
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData>(defaultData);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((res) => res.ok ? res.json() : defaultData)
      .then(setData)
      .catch(() => setData(defaultData))
      .finally(() => setLoading(false));
  }, []);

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
      label: "Ativos (COM / BF)",
      value: data.activeStudents.toLocaleString("pt-BR"),
      icon: UserCheck,
      color: "text-success-500",
      bg: "bg-success-500/10",
      ring: "ring-success-500/20",
      trend: data.totalStudents > 0 ? `${Math.round((data.activeStudents / data.totalStudents) * 100)}%` : null,
      trendUp: true,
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
    {
      label: "Casos de Sucesso",
      value: data.successCases.toLocaleString("pt-BR"),
      icon: Trophy,
      color: "text-primary-500",
      bg: "bg-primary-500/10",
      ring: "ring-primary-500/20",
    },
  ];

  const secondaryStats = [
    { label: "Health Score Medio", value: `${data.avgHealthScore}`, icon: TrendingUp, color: "text-success-500" },
    { label: "Tarefas Pendentes", value: data.pendingTasks.toLocaleString("pt-BR"), icon: Clock, color: "text-warning-500" },
    { label: "Mensagens Hoje", value: data.messagesToday.toLocaleString("pt-BR"), icon: MessageCircle, color: "text-primary-500" },
    { label: "Churned", value: data.churnedStudents.toLocaleString("pt-BR"), icon: Target, color: "text-destructive-500" },
  ];

  if (loading) {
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
      <div>
        <h1 className="text-xl font-bold text-neutral-50">Dashboard</h1>
        <p className="text-sm text-neutral-500 mt-0.5">Visao geral da gestao de CS - Comunidade RegLife</p>
      </div>

      {/* Primary KPI Cards */}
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

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Team Performance — wider */}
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
                          {member.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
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

        {/* Recent Alerts — narrower */}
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
