"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trophy, ExternalLink, X } from "lucide-react";

interface SuccessCase {
  id: string;
  title: string;
  description: string;
  category: string;
  resultValue: string | null;
  evidenceUrl: string | null;
  status: string;
  approvedAt: string | null;
  createdAt: string;
  student: { name: string; email: string };
}

const categoryLabels: Record<string, string> = {
  FIRST_SALE: "Primeira Venda",
  REVENUE_MILESTONE: "Marco de Faturamento",
  CAREER_CHANGE: "Transicao de Carreira",
  CERTIFICATION: "Certificacao",
  TESTIMONIAL: "Depoimento",
  OTHER: "Outro",
};

const statusConfig: Record<string, { label: string; variant: "secondary" | "warning" | "success" | "default" }> = {
  DRAFT: { label: "Rascunho", variant: "secondary" },
  PENDING_APPROVAL: { label: "Aguardando", variant: "warning" },
  APPROVED: { label: "Aprovado", variant: "success" },
  PUBLISHED: { label: "Publicado", variant: "default" },
};

export default function SuccessCasesPage() {
  const [cases, setCases] = useState<SuccessCase[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState("ALL");

  useEffect(() => {
    const params = filter !== "ALL" ? `?status=${filter}` : "";
    fetch(`/api/success-cases${params}`)
      .then((res) => res.json())
      .then((data) => setCases(data.cases || []))
      .catch(() => setCases([]));
  }, [filter]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-neutral-50">Casos de Sucesso</h2>
          <p className="text-neutral-500">{cases.length} casos registrados</p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4" /> Novo Caso
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          { label: "Total", value: cases.length, bg: "bg-primary-50", color: "text-primary-500" },
          { label: "Publicados", value: cases.filter(c => c.status === "PUBLISHED").length, bg: "bg-success-50", color: "text-success-600" },
          { label: "Aguardando", value: cases.filter(c => c.status === "PENDING_APPROVAL").length, bg: "bg-primary-50", color: "text-primary-600" },
          { label: "Rascunhos", value: cases.filter(c => c.status === "DRAFT").length, bg: "bg-neutral-900", color: "text-neutral-400" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4 text-center">
              <p className={`text-3xl font-bold ${stat.color}`}>{stat.value}</p>
              <p className="text-sm text-neutral-500 mt-1">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex gap-2">
        {["ALL", "DRAFT", "PENDING_APPROVAL", "APPROVED", "PUBLISHED"].map((s) => (
          <Button key={s} variant={filter === s ? "default" : "outline"} size="sm" onClick={() => setFilter(s)}>
            {s === "ALL" ? "Todos" : statusConfig[s]?.label || s}
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cases.map((c) => (
          <Card key={c.id} className="hover:border-primary-500/30 transition-colors">
            <CardHeader>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-primary-500" />
                  <CardTitle className="text-base">{c.title}</CardTitle>
                </div>
                <Badge variant={statusConfig[c.status]?.variant || "secondary"}>
                  {statusConfig[c.status]?.label || c.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <p className="text-sm text-neutral-400 line-clamp-3">{c.description}</p>
                <div className="flex items-center justify-between">
                  <Badge variant="secondary">{categoryLabels[c.category] || c.category}</Badge>
                  {c.resultValue && (
                    <span className="text-sm font-semibold text-success-600">{c.resultValue}</span>
                  )}
                </div>
                <div className="pt-2 border-t border-neutral-800">
                  <p className="text-sm text-neutral-500">Aluno: <span className="font-medium text-neutral-300">{c.student.name}</span></p>
                </div>
                <div className="flex gap-2">
                  {c.status === "PENDING_APPROVAL" && (
                    <Button size="sm" className="flex-1">Aprovar</Button>
                  )}
                  {c.status === "APPROVED" && (
                    <Button size="sm" className="flex-1">Publicar</Button>
                  )}
                  {c.evidenceUrl && (
                    <Button variant="outline" size="sm">
                      <ExternalLink className="h-3 w-3" /> Evidencia
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}

        {cases.length === 0 && (
          <div className="col-span-full text-center py-12">
            <Trophy className="h-12 w-12 text-neutral-700 mx-auto mb-4" />
            <p className="text-neutral-500">Nenhum caso de sucesso registrado ainda.</p>
            <Button className="mt-4" onClick={() => setShowForm(true)}>Registrar Primeiro Caso</Button>
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setShowForm(false)}>
          <div className="bg-background-secondary border border-neutral-800 rounded-xl shadow-xl w-full max-w-lg m-4" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-neutral-800 flex items-center justify-between">
              <h3 className="text-lg font-bold text-neutral-50">Novo Caso de Sucesso</h3>
              <Button type="button" variant="ghost" size="icon" onClick={() => setShowForm(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); setShowForm(false); }}>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Titulo</label>
                  <Input placeholder="Ex: Primeira venda de R$ 5.000" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Aluno (email)</label>
                  <Input type="email" placeholder="aluno@email.com" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Categoria</label>
                  <select className="w-full h-10 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-sm text-neutral-100">
                    {Object.entries(categoryLabels).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Descricao</label>
                  <textarea className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 min-h-[100px]" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Resultado</label>
                  <Input placeholder="Ex: R$ 10.000/mes" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">Link da Evidencia</label>
                  <Input placeholder="https://..." />
                </div>
              </div>
              <div className="p-6 border-t border-neutral-800 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
                <Button type="submit">Salvar</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
