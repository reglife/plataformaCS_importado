"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  TrendingUp,
  Users,
  Clock,
  Award,
  Loader2,
  ChevronRight,
  Activity,
  BarChart3,
  ArrowUpRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface CursEducaEngagement {
  summary: {
    totalStudents: number;
    activeLastWeek: number;
    activeLastMonth: number;
    avgProgress: number;
    completionRate: number;
    totalEnrollments: number;
  };
  progressDistribution: { label: string; count: number; color: string }[];
  topCourses: {
    name: string;
    enrollments: number;
    avgProgress: number;
    activeStudents: number;
  }[];
  recentActivity: {
    studentId: string;
    name: string;
    email: string;
    lastAccessAt: string | null;
    progress: number;
    status: string;
    courseName: string;
  }[];
  atRisk: {
    id: string;
    name: string;
    email: string;
    lastAccessAt: string | null;
    healthScore: number;
    daysInactive: number;
  }[];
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
  color?: "primary" | "success" | "warning" | "blue" | "danger";
}) {
  const colors = {
    primary: "text-primary-500 bg-primary-500/10",
    success: "text-success-500 bg-success-500/10",
    warning: "text-warning-500 bg-warning-500/10",
    blue: "text-blue-400 bg-blue-400/10",
    danger: "text-destructive-500 bg-destructive-500/10",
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

function timeAgo(dateStr: string | null) {
  if (!dateStr) return "Nunca";
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return "agora";
  if (diff < 3600) return `${Math.floor(diff / 60)}m atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d atrás`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function ProgressBar({ value, color = "primary" }: { value: number; color?: string }) {
  return (
    <div className="w-full h-1.5 rounded-full bg-neutral-800">
      <div
        className={`h-1.5 rounded-full transition-all ${
          color === "success" ? "bg-success-500" : color === "warning" ? "bg-warning-500" : "bg-primary-500"
        }`}
        style={{ width: `${Math.min(100, value)}%` }}
      />
    </div>
  );
}

export default function CurseducaEngajamentoPage() {
  const [data, setData] = useState<CursEducaEngagement | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/engagement/curseduca")
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center py-16 text-neutral-500 text-sm">
        Erro ao carregar dados de engajamento
      </div>
    );
  }

  const { summary, progressDistribution, topCourses, recentActivity, atRisk } = data;

  return (
    <div className="space-y-6 pb-6">
      {/* Metrics */}
      <div className="grid grid-cols-5 gap-4">
        <MetricCard
          icon={Users}
          label="Total Alunos"
          value={summary.totalStudents}
          color="blue"
        />
        <MetricCard
          icon={Activity}
          label="Ativos (7 dias)"
          value={summary.activeLastWeek}
          sub={`${summary.totalStudents > 0 ? Math.round((summary.activeLastWeek / summary.totalStudents) * 100) : 0}% do total`}
          color="success"
        />
        <MetricCard
          icon={TrendingUp}
          label="Ativos (30 dias)"
          value={summary.activeLastMonth}
          color="primary"
        />
        <MetricCard
          icon={BarChart3}
          label="Progresso Médio"
          value={`${Math.round(summary.avgProgress)}%`}
          color="warning"
        />
        <MetricCard
          icon={Award}
          label="Taxa Conclusão"
          value={`${Math.round(summary.completionRate)}%`}
          color="success"
        />
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Distribuição de progresso */}
        <Card className="p-4">
          <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-4">
            Distribuição de Progresso
          </h3>
          <div className="space-y-3">
            {progressDistribution.map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-neutral-300">{item.label}</span>
                  <span className="text-xs text-neutral-500">{item.count.toLocaleString("pt-BR")}</span>
                </div>
                <ProgressBar
                  value={summary.totalStudents > 0 ? (item.count / summary.totalStudents) * 100 : 0}
                  color={item.color}
                />
              </div>
            ))}
          </div>
        </Card>

        {/* Top cursos */}
        <Card className="p-4 col-span-2">
          <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-3">
            Cursos / Turmas com Mais Alunos Ativos
          </h3>
          <div className="space-y-2">
            {topCourses.slice(0, 8).map((course, i) => (
              <div key={i} className="flex items-center gap-3 py-1.5 border-b border-neutral-800/30 last:border-0">
                <span className="text-[10px] font-bold text-neutral-600 w-4 text-right">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium text-neutral-200 truncate">{course.name}</p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <ProgressBar value={course.avgProgress} color="primary" />
                    <span className="text-[10px] text-neutral-500 flex-shrink-0 w-8 text-right">
                      {Math.round(course.avgProgress)}%
                    </span>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xs font-semibold text-neutral-200">{course.activeStudents}</p>
                  <p className="text-[9px] text-neutral-600">ativos</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xs text-neutral-400">{course.enrollments}</p>
                  <p className="text-[9px] text-neutral-600">matrículas</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* Atividade recente */}
        <Card className="p-4">
          <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-3">
            Acessos Recentes
          </h3>
          <div className="space-y-2">
            {recentActivity.slice(0, 8).map((s, i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <div className="h-7 w-7 rounded-full bg-neutral-800 flex items-center justify-center flex-shrink-0">
                  <span className="text-[10px] font-bold text-neutral-400">
                    {s.name.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium text-neutral-200 truncate">{s.name}</p>
                  <p className="text-[10px] text-neutral-500 truncate">{s.courseName}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-[11px] font-semibold text-primary-400">{Math.round(s.progress)}%</p>
                  <p className="text-[9px] text-neutral-600">{timeAgo(s.lastAccessAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Em risco */}
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wide">
              Inativos em Risco
            </h3>
            <Badge variant="danger" className="text-[9px]">{atRisk.length}</Badge>
          </div>
          <div className="space-y-2">
            {atRisk.slice(0, 8).map((s, i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <div className="h-7 w-7 rounded-full bg-destructive-500/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-[10px] font-bold text-destructive-500">
                    {s.name.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium text-neutral-200 truncate">{s.name}</p>
                  <p className="text-[10px] text-neutral-500 truncate">{s.email}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <Badge variant="danger" className="text-[9px] py-0">
                    {s.daysInactive}d sem acesso
                  </Badge>
                  <p className="text-[9px] text-neutral-600 mt-0.5">Score: {s.healthScore}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
