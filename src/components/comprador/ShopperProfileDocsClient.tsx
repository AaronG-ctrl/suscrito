"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, FileText, Truck, Upload } from "lucide-react";
import { updateShopperVehicleAction } from "@/app/comprador/actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { uploadFileToStorage } from "@/lib/storageUpload";

export interface ShopperDocItem {
  name: string;
  path: string;
  signedUrl: string | null;
}

interface ShopperProfileDocsClientProps {
  userId: string;
  initialVehicleModel: string;
  initialVehiclePlate: string;
  initialDocs: ShopperDocItem[];
}

export function ShopperProfileDocsClient({
  userId,
  initialVehicleModel,
  initialVehiclePlate,
  initialDocs,
}: ShopperProfileDocsClientProps) {
  const router = useRouter();
  const [vehicleModel, setVehicleModel] = useState(initialVehicleModel);
  const [vehiclePlate, setVehiclePlate] = useState(initialVehiclePlate);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehicleFeedback, setVehicleFeedback] = useState<string | null>(null);

  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  async function handleSaveVehicle(e: React.FormEvent) {
    e.preventDefault();
    setSavingVehicle(true);
    setVehicleFeedback(null);
    const res = await updateShopperVehicleAction({
      vehicleModel,
      vehiclePlate,
    });
    setSavingVehicle(false);
    if (!res.ok) {
      setVehicleFeedback(res.error || "No se pudieron guardar los datos.");
    } else {
      setVehicleFeedback("Datos del vehículo actualizados.");
      router.refresh();
    }
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile) return;

    setDocError(null);
    setUploadingDoc(true);
    try {
      await uploadFileToStorage({
        file: docFile,
        bucket: "shopper_docs",
      });
      setDocFile(null);
      router.refresh();
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : "Error subiendo documento."
      );
    } finally {
      setUploadingDoc(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-mint-hover" />
          <h2 className="text-sm font-extrabold text-ocean">
            Vehículo visible para el cliente
          </h2>
        </div>

        <form onSubmit={handleSaveVehicle} className="space-y-3">
          <Input
            label="Modelo / Color del vehículo"
            placeholder="Ej. Toyota Corolla Blanco"
            value={vehicleModel}
            onChange={(e) => setVehicleModel(e.target.value)}
            required
          />
          <Input
            label="Placa"
            placeholder="Ej. AB123CD"
            value={vehiclePlate}
            onChange={(e) => setVehiclePlate(e.target.value)}
            required
          />
          {vehicleFeedback && (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> {vehicleFeedback}
            </p>
          )}
          <Button type="submit" variant="dark" fullWidth disabled={savingVehicle}>
            {savingVehicle ? "Guardando..." : "Guardar datos de vehículo"}
          </Button>
        </form>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="text-sm font-extrabold text-ocean">
            Documentos de verificación (shopper_docs)
          </h2>
          <p className="mt-0.5 text-xs text-secondary">
            Sube foto de tu cédula, licencia o carnet para que el administrador verifique tu cuenta.
          </p>
        </div>

        <form onSubmit={handleUploadDoc} className="space-y-3">
          <input
            type="file"
            accept="image/*,.pdf"
            onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
            className="block w-full cursor-pointer rounded-lg border border-dashed border-slate-300 bg-appbg p-3 text-xs text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-ocean file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
          />
          {docError && (
            <p className="text-xs font-medium text-red-600">{docError}</p>
          )}
          <Button
            type="submit"
            fullWidth
            disabled={uploadingDoc || !docFile}
          >
            <Upload className="h-4 w-4" />
            {uploadingDoc ? "Subiendo documento..." : "Subir documento"}
          </Button>
        </form>

        {initialDocs.length > 0 && (
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs font-bold uppercase tracking-wide text-secondary">
              Documentos cargados
            </p>
            {initialDocs.map((doc) => (
              <div
                key={doc.path}
                className="flex items-center justify-between rounded-lg bg-appbg px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-2 truncate font-medium text-ocean">
                  <FileText className="h-4 w-4 shrink-0 text-secondary" />
                  <span className="truncate">{doc.name}</span>
                </span>
                {doc.signedUrl && (
                  <a
                    href={doc.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 font-bold text-ocean underline decoration-mint"
                  >
                    Ver <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
