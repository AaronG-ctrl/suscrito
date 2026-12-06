"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

interface WhatsAppSimBannerProps {
  templateName: string;
  recipientPhone?: string | null;
  messageText: string;
  waMeUrl: string;
  simulated?: boolean;
}

export function WhatsAppSimBanner({
  templateName,
  recipientPhone,
  messageText,
  waMeUrl,
  simulated = true,
}: WhatsAppSimBannerProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <MessageCircle className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-ocean">
                {simulated ? "Modo Simulación WhatsApp" : "WhatsApp Cloud API"}
              </span>
              <Badge variant="success">{templateName}</Badge>
            </div>
            <p className="text-xs text-secondary">
              Destino: {recipientPhone ? recipientPhone : "Sin número configurado (selector manual)"}
            </p>
          </div>
        </div>

        <a
          href={waMeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
        >
          Abrir en wa.me
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-ocean/80 hover:text-ocean"
      >
        {expanded ? (
          <>
            Ocultar vista previa del mensaje <ChevronUp className="h-3.5 w-3.5" />
          </>
        ) : (
          <>
            Ver vista previa del mensaje <ChevronDown className="h-3.5 w-3.5" />
          </>
        )}
      </button>

      {expanded && (
        <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-emerald-200 bg-white p-3 font-sans text-xs leading-relaxed text-ocean">
          {messageText}
        </pre>
      )}
    </div>
  );
}
