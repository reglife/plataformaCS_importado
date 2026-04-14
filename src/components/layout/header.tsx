"use client";

import { Bell, Search, RefreshCw, Loader2, X } from "lucide-react";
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
        setSyncMessage(`${data.message}`);
        setTimeout(() => { setSyncMessage(null); window.location.reload(); }, 3000);
      } else {
        setSyncMessage(`Erro: ${data.error}: ${data.details || ""}`);
        setTimeout(() => setSyncMessage(null), 10000);
      }
    } catch (error) {
      setSyncMessage(`Erro de conexao: ${String(error)}`);
      setTimeout(() => setSyncMessage(null), 10000);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-neutral-800/60 bg-background-secondary/80 backdrop-blur-xl px-6">
        <div className="flex items-center gap-4 flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
            <Input placeholder="Buscar aluno por nome, email ou telefone..." className="pl-9 h-8 text-xs bg-neutral-900/40" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing} className="h-8 text-xs gap-1.5">
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {syncing ? "Sincronizando..." : "Sincronizar"}
          </Button>

          <div className="w-px h-5 bg-neutral-800 mx-1" />

          <Button variant="ghost" size="icon" className="relative h-8 w-8">
            <Bell className="h-4 w-4 text-neutral-400" />
            <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-destructive-500 text-[9px] font-bold text-white ring-2 ring-background-secondary">
              3
            </span>
          </Button>

          <div className="h-7 w-7 rounded-full bg-gradient-to-br from-primary-500 to-primary-400 flex items-center justify-center text-xs font-bold text-neutral-900 shadow-sm shadow-primary-500/20">
            R
          </div>
        </div>
      </header>

      {/* Sync feedback toast */}
      {syncMessage && (
        <div className={cn(
          "mx-6 mt-3 flex items-center gap-3 rounded-lg px-4 py-2.5 text-xs border animate-in fade-in slide-in-from-top-2 duration-200",
          !syncMessage.startsWith("Erro")
            ? "bg-success-50 border-success-300/20 text-success-500"
            : "bg-destructive-50 border-destructive-300/20 text-destructive-500"
        )}>
          <span className="flex-1">{syncMessage}</span>
          <button onClick={() => setSyncMessage(null)} className="text-neutral-500 hover:text-neutral-300 transition-colors">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
