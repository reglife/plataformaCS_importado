"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Plus,
  Clock,
  CheckCircle,
  AlertCircle,
  Calendar,
  User,
  X,
} from "lucide-react";

interface Task {
  id: string;
  title: string;
  description: string | null;
  type: string;
  priority: string;
  status: string;
  dueDate: string | null;
  csMember: { name: string };
  student: { name: string } | null;
  createdAt: string;
}

const typeLabels: Record<string, string> = {
  FOLLOW_UP: "Follow-up",
  ONBOARDING_CALL: "Call Onboarding",
  CHECK_IN: "Check-in",
  RECOVERY: "Recuperacao",
  SUCCESS_CASE: "Caso de Sucesso",
  GENERAL: "Geral",
};

const priorityConfig: Record<string, { label: string; variant: "secondary" | "warning" | "danger" | "default" }> = {
  LOW: { label: "Baixa", variant: "secondary" },
  MEDIUM: { label: "Media", variant: "default" },
  HIGH: { label: "Alta", variant: "warning" },
  URGENT: { label: "Urgente", variant: "danger" },
};

const statusConfig: Record<string, { label: string }> = {
  PENDING: { label: "Pendente" },
  IN_PROGRESS: { label: "Em Andamento" },
  COMPLETED: { label: "Concluida" },
  CANCELLED: { label: "Cancelada" },
};

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    const params = statusFilter !== "ALL" ? `?status=${statusFilter}` : "";
    fetch(`/api/tasks${params}`)
      .then((res) => res.json())
      .then((data) => setTasks(data.tasks || []))
      .catch(() => setTasks([]));
  }, [statusFilter]);

  async function updateTaskStatus(taskId: string, status: string) {
    try {
      await fetch(`/api/tasks`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: taskId, status }),
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status } : t))
      );
    } catch (error) {
      console.error("Failed to update task:", error);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-neutral-50">Tarefas</h2>
          <p className="text-neutral-500">Gestao de atividades do time de CS</p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4" /> Nova Tarefa
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        {["ALL", "PENDING", "IN_PROGRESS", "COMPLETED"].map((s) => (
          <Button key={s} variant={statusFilter === s ? "default" : "outline"} size="sm" onClick={() => setStatusFilter(s)}>
            {s === "ALL" ? "Todas" : statusConfig[s]?.label || s}
          </Button>
        ))}
      </div>

      {/* Tasks */}
      <div className="space-y-2">
        {tasks.map((task) => {
          const isOverdue = task.dueDate && new Date(task.dueDate) < new Date() && task.status !== "COMPLETED";
          const borderColor = isOverdue ? "border-l-destructive-500" : task.status === "COMPLETED" ? "border-l-success-600" : "border-l-primary-500";

          return (
            <Card key={task.id} className={`border-l-4 ${borderColor}`}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-medium text-neutral-100">{task.title}</p>
                      <Badge variant={priorityConfig[task.priority]?.variant || "secondary"} className="text-[10px]">
                        {priorityConfig[task.priority]?.label || task.priority}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {typeLabels[task.type] || task.type}
                      </Badge>
                      {isOverdue && (
                        <Badge variant="danger" className="text-[10px]">Atrasada</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-sm text-neutral-500">
                      <span className="flex items-center gap-1">
                        <User className="h-3 w-3" /> {task.csMember.name}
                      </span>
                      {task.student && <span>Aluno: {task.student.name}</span>}
                      {task.dueDate && (
                        <span className={`flex items-center gap-1 ${isOverdue ? "text-destructive-500" : ""}`}>
                          <Calendar className="h-3 w-3" />
                          {new Date(task.dueDate).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {task.status === "PENDING" && (
                      <Button size="sm" variant="outline" onClick={() => updateTaskStatus(task.id, "IN_PROGRESS")}>
                        Iniciar
                      </Button>
                    )}
                    {task.status === "IN_PROGRESS" && (
                      <Button size="sm" variant="success" onClick={() => updateTaskStatus(task.id, "COMPLETED")}>
                        <CheckCircle className="h-3 w-3" /> Concluir
                      </Button>
                    )}
                    {task.status === "COMPLETED" && (
                      <Badge variant="success">Concluida</Badge>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}

        {tasks.length === 0 && (
          <Card>
            <CardContent className="p-8 text-center text-neutral-500">
              Nenhuma tarefa encontrada.
            </CardContent>
          </Card>
        )}
      </div>

      {/* Add Task Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setShowForm(false)}>
          <div className="bg-background-secondary border border-neutral-800 rounded-xl shadow-xl w-full max-w-lg m-4" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-neutral-800 flex items-center justify-between">
              <h3 className="text-lg font-bold text-neutral-50">Nova Tarefa</h3>
              <Button type="button" variant="ghost" size="icon" onClick={() => setShowForm(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); setShowForm(false); }}>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Titulo</label>
                  <Input placeholder="Ex: Follow-up com aluno Maria" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Tipo</label>
                  <select className="w-full h-10 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-sm text-neutral-100">
                    {Object.entries(typeLabels).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Prioridade</label>
                  <select className="w-full h-10 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-sm text-neutral-100">
                    {Object.entries(priorityConfig).map(([key, conf]) => (
                      <option key={key} value={key}>{conf.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Data Limite</label>
                  <Input type="date" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Descricao</label>
                  <textarea className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 min-h-[80px]" />
                </div>
              </div>
              <div className="p-6 border-t border-neutral-800 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
                <Button type="submit">Criar Tarefa</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
