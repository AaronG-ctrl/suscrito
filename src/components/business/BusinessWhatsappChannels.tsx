"use client";

import React, { useState } from "react";
import { MessageCircle } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";

export interface B2BWhatsappChannel {
  label: string;
  phone: string;
}

export function normalizeVenezuelanWhatsappDigits(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  return digits.startsWith("58") ? digits : `58${digits.replace(/^0/, "")}`;
}

export function buildB2BWhatsappUrl(
  phone: string,
  message?: string
): string | null {
  const digits = normalizeVenezuelanWhatsappDigits(phone);
  if (!digits) return null;
  if (!message) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

interface BusinessWhatsappChannelButtonsProps {
  channels: B2BWhatsappChannel[];
  message?: string;
  onSelect?: () => void;
}

export function BusinessWhatsappChannelButtons({
  channels,
  message,
  onSelect,
}: BusinessWhatsappChannelButtonsProps) {
  const validChannels = channels
    .map((ch) => ({
      ...ch,
      url: buildB2BWhatsappUrl(ch.phone, message),
    }))
    .filter((ch): ch is B2BWhatsappChannel & { url: string } => Boolean(ch.url));

  if (validChannels.length === 0) return null;

  return (
    <div
      className={
        validChannels.length > 1
          ? "grid grid-cols-1 gap-2 sm:grid-cols-2"
          : "grid grid-cols-1 gap-2"
      }
    >
      {validChannels.map((ch) => (
        <a
          key={`${ch.label}-${ch.phone}`}
          href={ch.url}
          target="_blank"
          rel="noreferrer"
          onClick={onSelect}
          className="touch-manipulation flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-mint/60 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          <MessageCircle className="h-4 w-4 shrink-0 text-mint-hover dark:text-mint" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
              {ch.label}
            </p>
            <p className="truncate text-[11px] font-medium text-secondary">
              {ch.phone}
            </p>
          </div>
        </a>
      ))}
    </div>
  );
}

interface BusinessWhatsappHeaderButtonProps {
  supplierName: string;
  channels: B2BWhatsappChannel[];
}

export function BusinessWhatsappHeaderButton({
  supplierName,
  channels,
}: BusinessWhatsappHeaderButtonProps) {
  const [open, setOpen] = useState(false);

  if (channels.length === 0) return null;

  if (channels.length === 1) {
    const singleUrl = buildB2BWhatsappUrl(channels[0].phone);
    if (!singleUrl) return null;
    return (
      <a
        href={singleUrl}
        target="_blank"
        rel="noreferrer"
        aria-label="Escribir por WhatsApp"
        className="touch-manipulation inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean transition-colors hover:border-mint/50 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <MessageCircle className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Escribir por WhatsApp"
        className="touch-manipulation inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean transition-colors hover:border-mint/50 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <MessageCircle className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
        <span className="hidden sm:inline">WhatsApp</span>
      </button>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={`WhatsApp · ${supplierName}`}
        subtitle="Elige cualquiera de nuestros dos canales de atención"
      >
        <div className="space-y-2.5 pb-1">
          <p className="text-xs text-secondary">
            Puedes escribir o enviar tu pedido por cualquiera de estas dos líneas directas:
          </p>
          <BusinessWhatsappChannelButtons
            channels={channels}
            message={`Hola ${supplierName}, quisiera hacer una consulta o pedido.`}
            onSelect={() => setOpen(false)}
          />
        </div>
      </BottomSheet>
    </>
  );
}
