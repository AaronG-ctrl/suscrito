"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import { rateDeliveredOrderAction } from "@/app/cliente/actions";

interface OrderRatingCardProps {
  orderId: string;
  initialRating: number | null;
}

export function OrderRatingCard({
  orderId,
  initialRating,
}: OrderRatingCardProps) {
  const [rating, setRating] = useState<number>(initialRating ?? 0);
  const [saving, setSaving] = useState(false);

  async function handleRate(stars: number) {
    if (saving) return;
    setSaving(true);
    setRating(stars);
    await rateDeliveredOrderAction(orderId, stars);
    setSaving(false);
  }

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
      <p className="text-xs font-bold text-ocean">
        {rating > 0
          ? `¡Gracias por calificar tu entrega con ${rating}/5!`
          : "¿Cómo estuvo tu entrega?"}
      </p>
      <div className="mt-2 flex items-center gap-1.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            disabled={saving}
            onClick={() => handleRate(star)}
            aria-label={`Calificar con ${star} estrellas`}
            className="rounded-md p-1 transition-transform hover:scale-110"
          >
            <Star
              className={`h-5 w-5 ${
                star <= rating
                  ? "fill-amber-400 text-amber-400"
                  : "text-slate-300"
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
