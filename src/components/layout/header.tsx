"use client";

import { Bell, Search, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function Header() {
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  async function handleSync() {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.success) {
        setSyncMessage(`✅ ${data.message}`);
        // Auto-hide after 8s
        setTimeout(() => setSyncMessage(null), 8000);
        // Reload page to show new data
        window.location.reload();
      } else {
        setSyncMessage(`❌ ${data.error}: ${data.details || ""}`);
        setTimeout(() => setSyncMessage(null), 10000);
      }
    } catch (error) {
      setSyncMessage(`❌ Erro de conexão: ${String(error)}`);
      setTimeout(() => setSyncMessage(null), 10000);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-neutral-800 bg-background-secondary px-6">
        <div className="flex items-center gap-4 flex-1">
          <div className="relative w-96">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
            <Input placeholder="Buscar aluno por nome, email ou telefone..." className="pl-10" />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
            {syncing ? "Sincronizando..." : "Sincronizar"}
          </Button>

          <Button variant="ghost" size="icon" className="relative">
            <Bell className="h-5 w-5" />
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-destructive-500 text-[10px] text-white">
              3
            </span>
          </Button>

          <div className="h-8 w-8 rounded-full bg-primary-500 flex items-center justify-center text-sm font-bold text-neutral-900">
            R
          </div>
        </div>
      </header>

      {syncMessage && (
        <div className={cn(
          "mx-6 mt-2 px-4 py-3 rounded-lg text-sm border",
          syncMessage.startsWith("✅")
            ? "bg-success-900/30 border-success-700 text-success-600"
            : "bg-destructive-900/30 border-destructive-700 text-destructive-500"
        )}>
          {syncMessage}
          <button
            className="ml-3 text-neutral-500 hover:text-neutral-300"
            onClick={() => setSyncMessage(null)}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}
