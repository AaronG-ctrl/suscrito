"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { checkInRouteAction } from "@/app/comprador/actions";
import { Button } from "@/components/ui/Button";

export function RouteCheckInButton({ routeId }: { routeId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCheckIn() {
    setLoading(true);
    setError(null);
    const res = await checkInRouteAction(routeId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "Error haciendo check-in.");
    } else {
      router.refresh();
    }
  }

  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        variant="dark"
        size="sm"
        fullWidth
        disabled={loading}
        onClick={handleCheckIn}
      >
        <CheckCircle2 className="h-4 w-4 text-mint" />
        {loading ? "Confirmando..." : "Confirmar llegada a ruta"}
      </Button>
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
