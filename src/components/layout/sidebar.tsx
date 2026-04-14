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
} from "lucide-react";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/students", label: "Alunos", icon: Users },
  { href: "/team", label: "Time CS", icon: UserCheck },
  { href: "/tasks", label: "Tarefas", icon: ClipboardList },
  { href: "/success-cases", label: "Casos de Sucesso", icon: Trophy },
  { href: "/messages", label: "WhatsApp", icon: MessageCircle },
  { href: "/reports", label: "Relatorios", icon: BarChart3 },
  { href: "/notifications", label: "Notificacoes", icon: Bell },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 z-40 h-screen w-64 border-r border-neutral-800 bg-background-secondary">
      <div className="flex h-16 items-center border-b border-neutral-800 px-6">
        <span className="text-xl font-bold text-primary-500">reg</span>
        <span className="text-xl font-bold text-neutral-100">.life</span>
        <span className="ml-2 text-xs font-medium text-neutral-500 bg-neutral-800 px-2 py-0.5 rounded">CS</span>
      </div>

      <nav className="flex flex-col gap-1 p-4">
        {navItems.map((item) => {
          const isActive = pathname === item.href ||
            (item.href !== "/" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary-50 text-primary-500 border border-primary-300/20"
                  : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
              )}
            >
              <item.icon className="h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="absolute bottom-4 left-4 right-4">
        <div className="rounded-lg bg-neutral-900 border border-neutral-800 p-4">
          <p className="text-xs font-medium text-primary-500">Comunidade RegLife</p>
          <p className="mt-1 text-xs text-neutral-500">3.000+ alunos ativos</p>
        </div>
      </div>
    </aside>
  );
}
