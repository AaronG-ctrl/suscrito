export async function uploadFileToStorage(params: {
  file: File;
  bucket: "payment_proofs" | "receipts" | "shopper_docs";
  orderId?: string;
  routeId?: string;
  purpose?: "no_show" | "binance_qr";
}): Promise<{ path: string; signedUrl: string | null }> {
  const formData = new FormData();
  formData.append("file", params.file);
  formData.append("bucket", params.bucket);
  if (params.orderId) formData.append("orderId", params.orderId);
  if (params.routeId) formData.append("routeId", params.routeId);
  if (params.purpose) formData.append("purpose", params.purpose);

  const response = await fetch("/api/storage/upload", {
    method: "POST",
    body: formData,
  });

  const data = (await response.json()) as {
    ok?: boolean;
    path?: string;
    signedUrl?: string | null;
    error?: string;
  };

  if (!response.ok || !data.ok || !data.path) {
    throw new Error(data.error || "No se pudo subir el archivo.");
  }

  return {
    path: data.path,
    signedUrl: data.signedUrl ?? null,
  };
}
