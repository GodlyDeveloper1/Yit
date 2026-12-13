import { BlockfrostProvider, KoiosProvider, type TxWallet } from "@meshsdk/core";
import {
  RecurContract,
  type RecurParams,
  type SettingsDeployment,
  settingsRefFor,
} from "recur-off-chain";

import deployment from "../deployment.json";

export const NETWORK = "preprod" as const;
export const EXPLORER = "https://preprod.cexplorer.io";

const bfKey = (import.meta.env.VITE_BLOCKFROST_KEY ?? "").trim();
const koiosToken = (import.meta.env.VITE_KOIOS_TOKEN ?? "").trim();

export type Provider = BlockfrostProvider | KoiosProvider;
let _provider: Provider | null = null;
export function provider(): Provider {
  if (!_provider) {
    if (bfKey) {
      _provider = new BlockfrostProvider(bfKey);
    } else {
      const k = new KoiosProvider(`${window.location.origin}/koios/api/v1` as "preprod", koiosToken);
      // Mesh always sends "Authorization: Bearer <token>"; Koios rejects an
      // empty token (403), so drop the header on the public tier.
      if (!koiosToken) {
        const h = (k as unknown as { _axiosInstance: { defaults: { headers: Record<string, unknown> & { common?: Record<string, unknown> } } } })._axiosInstance.defaults.headers;
        delete h.Authorization;
        if (h.common) delete h.common.Authorization;
      }
      _provider = k;
    }
  }
  return _provider;
}
export const usingBlockfrost = bfKey !== "";

export type Deployment = {
  network: string;
  settings: SettingsDeployment | null;
  feeKeyHash: string | null;
  feeAddress?: string | null;
  minFeeBps: number;
};
export const DEPLOYMENT = deployment as Deployment;

export function recurParams(): RecurParams | null {
  const d = DEPLOYMENT;
  if (!d.settings || !d.feeKeyHash) return null;
  return { settings: settingsRefFor(d.settings, 0), feeKeyHash: d.feeKeyHash, minFeeBps: d.minFeeBps, feeAddress: d.feeAddress ?? undefined };
}

/** A contract instance. Without a wallet it can only read. */
export function recur(wallet?: TxWallet): RecurContract | null {
  const params = recurParams();
  if (!params) return null;
  return new RecurContract({
    provider: provider(),
    network: NETWORK,
    wallet: (wallet ?? undefined) as TxWallet,
    params,
  });
}

export const ada = (lovelace: bigint | number) =>
  (Number(lovelace) / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 });

export const short = (s: string, n = 8) => (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);

export const PERIODS: { label: string; ms: number }[] = [
  { label: "Every minute (demo)", ms: 60_000 },
  { label: "Hourly", ms: 3_600_000 },
  { label: "Daily", ms: 86_400_000 },
  { label: "Weekly", ms: 604_800_000 },
  { label: "Monthly (30 days)", ms: 2_592_000_000 },
];
export const periodLabel = (ms: number) =>
  PERIODS.find((p) => p.ms === ms)?.label ?? `${Math.round(ms / 60_000)} min`;

/** Plan links: /pay/<base64url json>. Everything the checkout needs, no server. */
export type Plan = { m: string; a: string; p: number; n: string; d?: string };
export const encodePlan = (p: Plan) =>
  btoa(JSON.stringify(p)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const decodePlan = (s: string): Plan => JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/")));

export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/user (declined|rejected)|cancel/i.test(msg)) return "You declined the request in your wallet.";
  if (/insufficient|not enough|UTxO Balance/i.test(msg)) return "Your wallet doesn't have enough tADA for this.";
  if (/collateral/i.test(msg)) return "Set collateral in your wallet (5 tADA) and try again.";
  if (/ledger refused|BadInputs|already spent|Unknown transaction input/i.test(msg))
    return "Your previous transaction is still settling. Wait about 30 seconds, refresh, and try again.";
  return msg.length > 260 ? `${msg.slice(0, 260)}…` : msg;
}
