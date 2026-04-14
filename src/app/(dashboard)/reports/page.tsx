"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, BarChart3, PieChart, Users, ClipboardList } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart as RePieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

interface ReportData {
  totalStudents: number;
  statusDistribution: { name: string; value: number }[];
  segmentDistribution: { name: string; value: number }[];
  healthDistribution: { name: string; value: number }[];
  teamStats: {
    name: string;
    students: number;
    tasks: number;
    completedThisMonth: number;
    avgHealth: number;
  }[];
}

const COLORS = {
  primary: "#FFC107",
  success: "#388E4A",
  warning: "#FF900A",
  danger: "#D44040",
  neutral: "#676767",
};

const PIE_COLORS = ["#FFC107", "#388E4A", "#FF900A", "#D44040", "#676767", "#FFB223", "#3BBE6A"];

const statusLabels: Record<string, string> = {
  ACTIVE: "Ativo",
  AT_RISK: "Em Risco",
  INACTIVE: "Inativo",
  CHURNED: "Churned",
  GRADUATED: "Graduado",
};

const segmentLabels: Record<string, string> = {
  ONBOARDING: "Onboarding",
  ADOPTING: "Adocao",
  ENGAGED: "Engajado",
  POWER_USER: "Power User",
  AT_RISK: "Em Risco",
};

export default function ReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/reports?type=overview")
      .then((res) => res.json())
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  function downloadCSV(type: string) {
    window.open(`/api/reports?type=${type}&format=csv`, "_blank");
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-neutral-500">
        Carregando relatorios...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-neutral-50">Relatorios</h2>
          <p className="text-neutral-500">Analises e exportacoes de dados</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => downloadCSV("overview")}>
            <Download className="h-4 w-4" /> Relatorio Geral
          </Button>
          <Button variant="outline" onClick={() => downloadCSV("students")}>
            <Users className="h-4 w-4" /> Exportar Alunos
          </Button>
          <Button variant="outline" onClick={() => downloadCSV("tasks")}>
            <ClipboardList className="h-4 w-4" /> Exportar Tarefas
          </Button>
        </div>
      </div>

      {data && (
        <>
          {/* Health Score Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-primary-500" />
                  Distribuicao de Health Score
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={data.healthDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2E2E2E" />
                    <XAxis dataKey="name" tick={{ fill: "#878787", fontSize: 11 }} angle={-20} textAnchor="end" height={60} />
                    <YAxis tick={{ fill: "#878787" }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#171717", border: "1px solid #2E2E2E", borderRadius: 8, color: "#E0E0E0" }}
                      labelStyle={{ color: "#FFC107" }}
                    />
                    <Bar dataKey="value" name="Alunos" radius={[4, 4, 0, 0]}>
                      {data.healthDistribution.map((_, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={[COLORS.danger, COLORS.warning, COLORS.primary, COLORS.success, "#3BBE6A"][index]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PieChart className="h-5 w-5 text-primary-500" />
                  Status dos Alunos
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <RePieChart>
                    <Pie
                      data={data.statusDistribution.map((s) => ({
                        ...s,
                        name: statusLabels[s.name] || s.name,
                      }))}
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                    >
                      {data.statusDistribution.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: "#171717", border: "1px solid #2E2E2E", borderRadius: 8, color: "#E0E0E0" }}
                    />
                    <Legend wrapperStyle={{ color: "#878787" }} />
                  </RePieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Segment Distribution */}
          <Card>
            <CardHeader>
              <CardTitle>Distribuicao por Segmento</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={data.segmentDistribution.map((s) => ({
                  ...s,
                  name: segmentLabels[s.name] || s.name,
                }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2E2E2E" />
                  <XAxis dataKey="name" tick={{ fill: "#878787" }} />
                  <YAxis tick={{ fill: "#878787" }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#171717", border: "1px solid #2E2E2E", borderRadius: 8, color: "#E0E0E0" }}
                    labelStyle={{ color: "#FFC107" }}
                  />
                  <Bar dataKey="value" name="Alunos" fill={COLORS.primary} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Team Comparison */}
          <Card>
            <CardHeader>
              <CardTitle>Comparativo do Time</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-neutral-800">
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">CSM</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Alunos</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Tarefas Ativas</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Concluidas (Mes)</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Health Medio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {data.teamStats.map((member) => (
                      <tr key={member.name} className="hover:bg-neutral-900/50">
                        <td className="px-4 py-3 font-medium text-neutral-100">{member.name}</td>
                        <td className="px-4 py-3 text-neutral-300">{member.students}</td>
                        <td className="px-4 py-3 text-neutral-300">{member.tasks}</td>
                        <td className="px-4 py-3 text-neutral-300">{member.completedThisMonth}</td>
                        <td className="px-4 py-3">
                          <Badge variant={member.avgHealth >= 70 ? "success" : member.avgHealth >= 50 ? "warning" : "danger"}>
                            {member.avgHealth}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
