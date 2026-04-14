"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Users, Plus, ClipboardList, TrendingUp, X } from "lucide-react";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  maxStudents: number;
  _count: { students: number; tasks: number };
  avgHealthScore: number;
  completedTasksThisMonth: number;
}

export default function TeamPage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: "", email: "", role: "CS", maxStudents: 1000 });

  useEffect(() => {
    fetch("/api/team")
      .then((res) => res.json())
      .then((data) => setMembers(data.members || []))
      .catch(() => setMembers([]));
  }, []);

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        const newMember = await res.json();
        setMembers((prev) => [...prev, newMember]);
        setShowForm(false);
        setFormData({ name: "", email: "", role: "CS", maxStudents: 1000 });
      }
    } catch (error) {
      console.error("Failed to add member:", error);
    }
  }

  const totalStudents = members.reduce((sum, m) => sum + (m._count?.students || 0), 0);
  const totalTasks = members.reduce((sum, m) => sum + (m._count?.tasks || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-neutral-50">Time de CS</h2>
          <p className="text-neutral-500">{members.length} membros gerenciando {totalStudents.toLocaleString("pt-BR")} alunos</p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4" /> Adicionar Membro
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-lg bg-primary-50 flex items-center justify-center">
              <Users className="h-6 w-6 text-primary-500" />
            </div>
            <div>
              <p className="text-sm text-neutral-500">Media Alunos/CSM</p>
              <p className="text-xl font-bold text-neutral-50">{members.length ? Math.round(totalStudents / members.length) : 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-lg bg-success-50 flex items-center justify-center">
              <ClipboardList className="h-6 w-6 text-success-600" />
            </div>
            <div>
              <p className="text-sm text-neutral-500">Tarefas Ativas</p>
              <p className="text-xl font-bold text-neutral-50">{totalTasks}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-lg bg-primary-50 flex items-center justify-center">
              <TrendingUp className="h-6 w-6 text-primary-600" />
            </div>
            <div>
              <p className="text-sm text-neutral-500">Capacidade Utilizada</p>
              <p className="text-xl font-bold text-neutral-50">
                {members.length ? Math.round((totalStudents / members.reduce((s, m) => s + m.maxStudents, 0)) * 100) : 0}%
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Team Members */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {members.map((member) => (
          <Card key={member.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary-500 flex items-center justify-center text-neutral-900 font-semibold text-sm">
                    {member.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                  </div>
                  <div>
                    <CardTitle className="text-base">{member.name}</CardTitle>
                    <p className="text-sm text-neutral-500">{member.email}</p>
                  </div>
                </div>
                <Badge variant={member.role === "LEADER" ? "default" : "secondary"}>
                  {member.role === "LEADER" ? "Lider" : "CSM"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-neutral-500">Carteira</span>
                    <span className="font-medium text-neutral-300">{member._count?.students || 0} / {member.maxStudents}</span>
                  </div>
                  <ProgressBar value={member._count?.students || 0} max={member.maxStudents} showLabel={false} />
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="text-center p-2 bg-neutral-900 border border-neutral-800 rounded-lg">
                    <p className="text-lg font-bold text-neutral-100">{member._count?.tasks || 0}</p>
                    <p className="text-xs text-neutral-500">Tarefas</p>
                  </div>
                  <div className="text-center p-2 bg-neutral-900 border border-neutral-800 rounded-lg">
                    <p className="text-lg font-bold text-neutral-100">{member.avgHealthScore || 0}%</p>
                    <p className="text-xs text-neutral-500">Health Medio</p>
                  </div>
                </div>
                <div className="flex gap-2 pt-2">
                  <Button variant="outline" size="sm" className="flex-1">
                    <ClipboardList className="h-3 w-3" /> Tarefas
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1">
                    <Users className="h-3 w-3" /> Alunos
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Add Member Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setShowForm(false)}>
          <div className="bg-background-secondary border border-neutral-800 rounded-xl shadow-xl w-full max-w-md m-4" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleAddMember}>
              <div className="p-6 border-b border-neutral-800 flex items-center justify-between">
                <h3 className="text-lg font-bold text-neutral-50">Adicionar Membro</h3>
                <Button type="button" variant="ghost" size="icon" onClick={() => setShowForm(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Nome</label>
                  <Input value={formData.name} onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))} required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Email</label>
                  <Input type="email" value={formData.email} onChange={(e) => setFormData(p => ({ ...p, email: e.target.value }))} required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Funcao</label>
                  <select
                    className="w-full h-10 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-sm text-neutral-100"
                    value={formData.role}
                    onChange={(e) => setFormData(p => ({ ...p, role: e.target.value }))}
                  >
                    <option value="CS">CSM</option>
                    <option value="LEADER">Lider</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Max. Alunos</label>
                  <Input type="number" value={formData.maxStudents} onChange={(e) => setFormData(p => ({ ...p, maxStudents: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="p-6 border-t border-neutral-800 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
                <Button type="submit">Adicionar</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
