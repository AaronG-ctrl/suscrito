import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import {
  ShopperProfileDocsClient,
  type ShopperDocItem,
} from "@/components/comprador/ShopperProfileDocsClient";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getCurrentUserWithProfile } from "@/lib/auth";
import { formatUsd } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  computeWalletBalance,
  formatWalletTypeLabel,
  TX_TYPE_DEBIT,
  WALLET_TYPE_EARNINGS,
  WALLET_TYPE_OPERATING,
} from "@/lib/wallets";
import type { WalletLedgerEntry } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CompradorBilleteraPage() {
  const current = await getCurrentUserWithProfile();
  const profile = current?.profile;
  const admin = createAdminClient();

  const { data: ledger } = await admin
    .from("wallets_ledger")
    .select("*")
    .eq("user_id", current?.userId ?? "")
    .order("created_at", { ascending: false })
    .limit(30)
    .returns<WalletLedgerEntry[]>();

  const entries = ledger ?? [];

  const earningsBalance = computeWalletBalance(entries, WALLET_TYPE_EARNINGS);
  const operatingBalance = computeWalletBalance(entries, WALLET_TYPE_OPERATING);

  let docs: ShopperDocItem[] = [];
  if (current?.userId) {
    const { data: files } = await admin.storage
      .from("shopper_docs")
      .list(`${current.userId}/docs`, { limit: 20 });

    docs = await Promise.all(
      (files ?? []).map(async (f) => {
        const path = `${current.userId}/docs/${f.name}`;
        const { data: signed } = await admin.storage
          .from("shopper_docs")
          .createSignedUrl(path, 3600);
        return {
          name: f.name,
          path,
          signedUrl: signed?.signedUrl ?? null,
        };
      })
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-ocean">Mi Billetera</h1>
          <p className="text-xs text-secondary">Ganancias, fondo operativo y perfil</p>
        </div>
        <Badge variant="info">
          <Wallet className="h-3 w-3" /> Comprador
        </Badge>
      </div>

      {/* Wallet KPIs */}
      <div className="grid grid-cols-2 gap-3">
        <Card variant="dark">
          <p className="text-xs text-white/75">Ganancias acumuladas</p>
          <p className="price mt-1 text-2xl font-extrabold text-mint">
            {formatUsd(earningsBalance)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-secondary">Fondo operativo</p>
          <p className="price mt-1 text-2xl font-extrabold text-ocean">
            {formatUsd(operatingBalance)}
          </p>
        </Card>
      </div>

      {/* Transactions */}
      <Card className="space-y-3">
        <h2 className="text-sm font-extrabold text-ocean">Movimientos recientes</h2>
        {entries.length === 0 ? (
          <p className="text-xs text-secondary">
            Aún no tienes movimientos registrados en tu billetera.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {entries.map((entry) => {
              const isCredit =
                entry.tx_type !== TX_TYPE_DEBIT && Number(entry.amount_usd) >= 0;
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        isCredit
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-amber-50 text-amber-600"
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-ocean">
                        {entry.description || entry.tx_type}
                      </p>
                      <p className="text-[11px] text-secondary">
                        {formatWalletTypeLabel(entry.wallet_type)} ·{" "}
                        {entry.created_at
                          ? new Date(entry.created_at).toLocaleDateString("es-VE", {
                              day: "2-digit",
                              month: "short",
                            })
                          : ""}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`price text-xs font-extrabold ${
                      isCredit ? "text-emerald-700" : "text-red-600"
                    }`}
                  >
                    {isCredit ? "+" : ""}
                    {formatUsd(Number(entry.amount_usd))}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ShopperProfileDocsClient
        userId={current?.userId ?? ""}
        initialVehicleModel={profile?.vehicle_model ?? ""}
        initialVehiclePlate={profile?.vehicle_plate ?? ""}
        initialDocs={docs}
      />
    </div>
  );
}
