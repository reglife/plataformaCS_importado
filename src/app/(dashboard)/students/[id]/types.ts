import type { AlunoEstado, AlunoSnapshot } from "@/lib/aluno-db";

export interface StudentTagView { name: string; color: string; }
export interface StudentNoteView { id: string; content: string; csMemberName: string; createdAt: string; }
export interface TouchpointView { id: string; channel: string; direction: string; summary: string | null; createdAt: string; }

export interface StudentCore {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  document: string | null;
  cursEducaId: string | null;
  clintContactId: string | null;
  healthScore: number;
  status: string;
  progressPercent: number;
  enrollmentDate: string | null;
  lastAccessAt: string | null;
  csMemberName: string | null;
  tags: StudentTagView[];
  notes: StudentNoteView[];
  touchpoints: TouchpointView[];
}

export interface StudentDetailData {
  student: StudentCore;
  aluno: AlunoEstado | null;
  snapshots: AlunoSnapshot[];
}
