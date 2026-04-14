"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  UserCheck,
  AlertTriangle,
  Trophy,
  TrendingUp,
  Clock,
  MessageCircle,
  Target,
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
  totalStudents: 3247,
  activeStudents: 2890,
  atRiskStudents: 234,
  churnedStudents: 123,
  successCases: 89,
  pendingTasks: 47,
  avgHealthScore: 72,
  messagesToday: 156,
  teamPerformance: [
    { name: "CSM 1", students: 1082, tasksCompleted: 23, avgHealth: 74 },
    { name: "CSM 2", students: 1083, tasksCompleted: 19, avgHealth: 71 },
    { name: "CSM 3", students: 1082, tasksCompleted: 21, avgHealth: 70 },
  ],
  recentAlerts: [
    { id: "1", studentName: "Maria Silva", type: "AT_RISK", message: "Sem acesso ha 15 dias", createdAt: "2026-04-13T10:30:00" },
    { id: "2", studentName: "Joao Santos", type: "LOW_PROGRESS", message: "Progresso estagnado em 12%", createdAt: "2026-04-13T09:15:00" },
    { id: "3", studentName: "Ana Oliveira", type: "SUCCESS", message: "Completou 100% do curso", createdAt: "2026-04-13T08:00:00" },
  ],
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData>(defaultData);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((res) => res.ok ? res.json() : defaultData)
      .then(setData)
      .catch(() => setData(defaultData));
  }, []);

  const stats = [
    { label: "Total Alunos", value: data.totalStudents.toLocaleString("pt-BR"), icon: Users, color: "text-primary-500", bg: "bg-primary-50" },
    { label: "Ativos", value: data.activeStudents.toLocaleString("pt-BR"), icon: UserCheck, color: "text-success-600", bg: "bg-success-50" },
    { label: "Em Risco", value: data.atRiskStudents.toLocaleString("pt-BR"), icon: AlertTriangle, color: "text-destructive-500", bg: "bg-destructive-50" },
    { label: "Casos de Sucesso", value: data.successCases.toLocaleString("pt-BR"), icon: Trophy, color: "text-primary-500", bg: "bg-primary-50" },
    { label: "Health Score Medio", value: `${data.avgHealthScore}%`, icon: TrendingUp, color: "text-success-600", bg: "bg-success-50" },
    { label: "Tarefas Pendentes", value: data.pendingTasks.toLocaleString("pt-BR"), icon: Clock, color: "text-primary-700", bg: "bg-primary-50" },
    { label: "Mensagens Hoje", value: data.messagesToday.toLocaleString("pt-BR"), icon: MessageCircle, color: "text-success-700", bg: "bg-success-50" },
    { label: "Churned", value: data.churnedStudents.toLocaleString("pt-BR"), icon: Target, color: "text-destructive-500", bg: "bg-destructive-50" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-neutral-50">Dashboard</h2>
        <p className="text-neutral-500">Visao geral da gestao de CS - Comunidade RegLife</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-neutral-500">{stat.label}</p>
                  <p className="text-2xl font-bold mt-1 text-neutral-50">{stat.value}</p>
                </div>
                <div className={`flex h-12 w-12 items-center justify-center rounded-lg ${stat.bg}`}>
                  <stat.icon className={`h-6 w-6 ${stat.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Team Performance */}
        <Card>
          <CardHeader>
            <CardTitle>Performance do Time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {data.teamPerformance.map((member) => (
                <div key={member.name} className="flex items-center justify-between p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                  <div>
                    <p className="font-medium text-neutral-100">{member.name}</p>
                    <p className="text-sm text-neutral-500">{member.students} alunos</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-sm font-medium text-neutral-200">{member.tasksCompleted}</p>
                      <p className="text-xs text-neutral-500">tarefas</p>
                    </div>
                    <div className="text-right">
                      <Badge variant={member.avgHealth >= 70 ? "success" : "warning"}>
                        {member.avgHealth}% health
                      </Badge>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Recent Alerts */}
        <Card>
          <CardHeader>
            <CardTitle>Alertas Recentes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.recentAlerts.map((alert) => (
                <div key={alert.id} className="flex items-start gap-3 p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                  <div className={`mt-0.5 h-2 w-2 rounded-full flex-shrink-0 ${
                    alert.type === "AT_RISK" ? "bg-destructive-500" :
                    alert.type === "LOW_PROGRESS" ? "bg-primary-500" : "bg-success-600"
                  }`} />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm text-neutral-100">{alert.studentName}</p>
                    <p className="text-sm text-neutral-500">{alert.message}</p>
                  </div>
                  <Badge variant={
                    alert.type === "AT_RISK" ? "danger" :
                    alert.type === "LOW_PROGRESS" ? "warning" : "success"
                  }>
                    {alert.type === "AT_RISK" ? "Risco" :
                     alert.type === "LOW_PROGRESS" ? "Atencao" : "Sucesso"}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
