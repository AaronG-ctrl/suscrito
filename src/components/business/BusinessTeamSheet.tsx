"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, UserCog } from "lucide-react";
import {
  removeB2BSupplierMemberAction,
  upsertB2BSupplierMemberAction,
} from "@/app/business/panel/actions";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { B2BMemberRole } from "@/types/business";

export interface TeamMemberRow {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone?: string | null;
  memberRole: B2BMemberRole;
}

const ROLE_LABELS: Record<B2BMemberRole, string> = {
  owner: "Propietaria",
  manager: "Operador",
  driver: "Repartidor",
};

interface BusinessTeamSheetProps {
  open: boolean;
  onClose: () => void;
  supplierId: string;
  supplierName: string;
  currentUserId: string;
  members: TeamMemberRow[];
}

export function BusinessTeamSheet({
  open,
  onClose,
  supplierId,
  supplierName,
  currentUserId,
  members,
}: BusinessTeamSheetProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [memberRole, setMemberRole] = useState<B2BMemberRole>("owner");
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setSuccessMsg(null);
    setBusy(true);

    const res = await upsertB2BSupplierMemberAction({
      supplierId,
      fullName,
      email,
      password,
      memberRole,
    });

    setBusy(false);
    if (!res.ok) {
      setError(res.error || "No se pudo guardar el usuario.");
      return;
    }

    setSuccessMsg(`Acceso habilitado para ${email.trim().toLowerCase()}.`);
    setFullName("");
    setEmail("");
    setPassword("");
    router.refresh();
  }

  async function handleRemove(memberId: string) {
    setError(null);
    setSuccessMsg(null);
    setRemovingId(memberId);

    const res = await removeB2BSupplierMemberAction({
      supplierId,
      memberId,
    });

    setRemovingId(null);
    if (!res.ok) {
      setError(res.error || "No se pudo revocar el acceso.");
      return;
    }

    router.refresh();
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Equipo · ${supplierName}`}
      subtitle="Usuarios con acceso directo al panel del proveedor"
    >
      <div className="max-h-[75dvh] space-y-4 overflow-y-auto pr-0.5">
        <div className="space-y-2">
          {members.length === 0 ? (
            <Card padding="sm" className="text-xs text-secondary">
              Aún no hay usuarias propias de {supplierName}. Crea una cuenta abajo (por ejemplo para Rosa o Liset) y al iniciar sesión entrarán directo a su panel.
            </Card>
          ) : (
            <Card
              padding="none"
              className="divide-y divide-slate-200/70 dark:divide-slate-800"
            >
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-bold text-ocean dark:text-slate-100">
                        {m.fullName}
                      </span>
                      <Badge variant="ai">{ROLE_LABELS[m.memberRole]}</Badge>
                    </div>
                    <p className="truncate text-[11px] text-secondary">
                      {m.email}
                      {m.phone ? ` · WhatsApp ${m.phone}` : ""}
                    </p>
                  </div>

                  {m.userId !== currentUserId && (
                    <button
                      type="button"
                      disabled={removingId === m.id}
                      onClick={() => handleRemove(m.id)}
                      aria-label={`Revocar acceso de ${m.fullName}`}
                      className="rounded p-1.5 text-secondary hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <p className="flex items-center gap-1.5 text-xs font-bold text-ocean dark:text-slate-100">
            <UserCog className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
            Crear o vincular usuario de {supplierName}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nombre (ej. Rosa Fasano) *"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as B2BMemberRole)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="owner">Propietaria</option>
              <option value="manager">Operador</option>
              <option value="driver">Repartidor</option>
            </select>
          </div>

          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo electrónico *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Contraseña (mín. 6 si es usuario nuevo)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}
          {successMsg && (
            <p className="text-xs font-semibold text-emerald-600">{successMsg}</p>
          )}

          <Button type="submit" variant="primary" size="lg" fullWidth disabled={busy}>
            <Plus className="h-4 w-4" />
            {busy ? "Guardando..." : "Habilitar acceso proveedor"}
          </Button>
        </form>
      </div>
    </BottomSheet>
  );
}
