"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Trophy,
  MessageCircle,
  ClipboardList,
  BarChart3,
  Bell,
  TrendingUp,
  MessageSquare,
  BookOpen,
  ChevronRight,
  Users2,
  RefreshCw,
  Layers,
  GitMerge,
  FilePlus2,
  Target,
  IdCard,
} from "lucide-react";

const mainNav = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/students", label: "Alunos", icon: Users },
  { href: "/fichas", label: "Fichas", icon: IdCard },
  { href: "/enrollments/transitions", label: "Renovacoes", icon: RefreshCw },
  { href: "/team", label: "Time CS", icon: UserCheck },
  { href: "/tasks", label: "Tarefas", icon: ClipboardList },
  { href: "/success-cases", label: "Casos de Sucesso", icon: Trophy },
  { href: "/messages", label: "WhatsApp", icon: MessageCircle },
  { href: "/reports", label: "Relatorios", icon: BarChart3 },
  { href: "/notifications", label: "Notificacoes", icon: Bell },
  { href: "/atualiza-playergroups", label: "PlayerGroups", icon: Users2 },
  { href: "/playergroup-unico", label: "PlayerGroup Unico", icon: Layers },
  { href: "/consolidar-playergroups", label: "Consolidar PGs", icon: GitMerge },
  { href: "/criar-playergroups", label: "Criar PGs (lote)", icon: FilePlus2 },
  { href: "/gestao-profit", label: "Gestao de Profit", icon: Target },
];

const engajamentoNav = [
  { href: "/engajamento/discord", label: "Discord", icon: MessageSquare },
  { href: "/engajamento/curseduca", label: "Curseduca", icon: BookOpen },
];

export function Sidebar() {
  const pathname = usePathname();
  const isEngajamento = pathname.startsWith("/engajamento");

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 flex-col border-r border-neutral-800/60 bg-background-secondary">
      {/* Logo */}
      <div className="flex h-16 items-center justify-between border-b border-neutral-800/60 px-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="RegLife"
          style={{ height: 36, width: "auto", objectFit: "contain" }}
        />
        <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
          CS
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
          Menu
        </p>
        {mainNav.map((item) => {
          const isActive = pathname === item.href ||
            (item.href !== "/" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150",
                isActive
                  ? "bg-primary-500/10 text-primary-500"
                  : "text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
              )}
            >
              <item.icon className={cn(
                "h-[18px] w-[18px] transition-colors",
                isActive ? "text-primary-500" : "text-neutral-500 group-hover:text-neutral-300"
              )} />
              {item.label}
              {isActive && (
                <div className="ml-auto h-1.5 w-1.5 rounded-full bg-primary-500" />
              )}
            </Link>
          );
        })}

        {/* Engajamento section */}
        <div className="mt-2">
          <p className="mb-1 mt-3 px-3 text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
            Engajamento
          </p>

          {/* Parent link */}
          <Link
            href="/engajamento"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150",
              isEngajamento
                ? "bg-primary-500/10 text-primary-500"
                : "text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            )}
          >
            <TrendingUp className={cn(
              "h-[18px] w-[18px] transition-colors",
              isEngajamento ? "text-primary-500" : "text-neutral-500 group-hover:text-neutral-300"
            )} />
            Engajamento
            {isEngajamento && (
              <div className="ml-auto h-1.5 w-1.5 rounded-full bg-primary-500" />
            )}
          </Link>

          {/* Sub-items — visible always or only when active */}
          <div className="ml-4 mt-0.5 space-y-0.5 border-l border-neutral-800/60 pl-2">
            {engajamentoNav.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-all duration-150",
                    isActive
                      ? "bg-primary-500/10 text-primary-500"
                      : "text-neutral-500 hover:bg-neutral-800/40 hover:text-neutral-200"
                  )}
                >
                  <item.icon className={cn(
                    "h-3.5 w-3.5 transition-colors",
                    isActive ? "text-primary-500" : "text-neutral-600 group-hover:text-neutral-400"
                  )} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Footer card */}
      <div className="p-3">
        <div className="rounded-xl bg-gradient-to-br from-primary-100 to-neutral-900 border border-neutral-800/60 p-4">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-500/20">
              <Users className="h-3.5 w-3.5 text-primary-500" />
            </div>
            <div>
              <p className="text-xs font-semibold text-neutral-200">Comunidade RegLife</p>
              <p className="text-[10px] text-neutral-500">9.500+ membros</p>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
