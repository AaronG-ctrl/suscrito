import type { WalletLedgerEntry } from "@/types/database";

export const WALLET_TYPE_EARNINGS = "comprador_ganancias" as const;
export const WALLET_TYPE_OPERATING = "comprador_operativo" as const;

export const TX_TYPE_CREDIT = "ingreso" as const;
export const TX_TYPE_DEBIT = "egreso" as const;

export function formatWalletTypeLabel(walletType: string): string {
  switch (walletType) {
    case WALLET_TYPE_EARNINGS:
      return "Ganancias";
    case WALLET_TYPE_OPERATING:
      return "Fondo operativo";
    default:
      return walletType;
  }
}

export function computeWalletBalance(
  entries: WalletLedgerEntry[],
  walletType: string
): number {
  return entries
    .filter((e) => e.wallet_type === walletType)
    .reduce((acc, e) => {
      const raw = Number(e.amount_usd || 0);
      if (e.tx_type === TX_TYPE_DEBIT && raw > 0) {
        return acc - raw;
      }
      return acc + raw;
    }, 0);
}
