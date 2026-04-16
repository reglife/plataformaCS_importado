"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { MessageSquare, BookOpen } from "lucide-react";

const tabs = [
  { href: "/engajamento/discord", label: "Discord", icon: MessageSquare },
  { href: "/engajamento/curseduca", label: "Curseduca", icon: BookOpen },
];

export default function EngajamentoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      {/* Header */}
      <div className="px-1 pt-2 pb-0">
        <h1 className="text-xl font-bold text-neutral-50">Engajamento</h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          Acompanhe a atividade da comunidade no Discord e progresso na Curseduca
        </p>

        {/* Sub-tabs */}
        <div className="flex gap-0 mt-4 border-b border-neutral-800/60">
          {tabs.map((tab) => {
            const isActive = pathname === tab.href || pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-colors relative",
                  isActive
                    ? "text-primary-500"
                    : "text-neutral-400 hover:text-neutral-200"
                )}
              >
                <tab.icon className="h-4 w-4" />
                {tab.label}
                {isActive && (
                  <div className="absolute bottom-0 left-2 right-2 h-0.5 bg-primary-500 rounded-full" />
                )}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-auto pt-4 px-1">{children}</div>
    </div>
  );
}
