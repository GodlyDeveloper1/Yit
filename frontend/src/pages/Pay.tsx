import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, ShieldCheck } from "lucide-react";
import { keyHashOf, MIN_RESERVE } from "recur-off-chain";

import { NotDeployed } from "../components/NotDeployed";
import { TxStatus } from "../components/TxStatus";
import { WalletButton } from "../components/Layout";
import { ada, decodePlan, periodLabel, recur, short } from "../lib/chain";
import { useTx } from "../lib/useTx";
import { rememberAddress } from "./AppPage";
import { useWallet } from "../lib/wallet";

export default function Pay() {
  const { plan: raw } = useParams();
  const plan = useMemo(() => { try { return decodePlan(raw ?? ""); } catch { return null; } }, [raw]);
  const { api } = useWallet();
  const [periods, setPeriods] = useState(3);
  const tx = useTx();
  if (!recur()) return <div className="wrap page-head"><NotDeployed /></div>;
  if (!plan) return <div className="wrap page-head"><h1>Invalid link</h1><p className="muted">This checkout link is broken. Ask the merchant for a new one.</p></div>;
  const amount = BigInt(Math.round(Number(plan.a) * 1e6));
  const deposit = amount * BigInt(periods) + MIN_RESERVE;
  return (
    <div className="wrap" style={{ padding: "80px 0 120px", display: "grid", placeItems: "center" }}>
      <div className="card" style={{ width: "min(520px, 100%)", padding: 34 }}>
        <span className="kicker">Subscribe with Recur</span>
        <h1 style={{ fontSize: 42, letterSpacing: "-.03em", margin: "0 0 6px" }}>{plan.n}</h1>
        <p className="muted mono" style={{ fontSize: 13 }}>to {short(plan.m, 12)}</p>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, margin: "26px 0" }}>
          <span className="mono" style={{ fontSize: 54, fontWeight: 600, letterSpacing: "-.04em" }}>{ada(amount)}</span>
          <span className="muted">ADA · {periodLabel(plan.p).toLowerCase()}</span>
        </div>
        <label>Prefund
          <select value={periods} onChange={(e) => setPeriods(Number(e.target.value))}>
            {[1, 3, 6, 12].map((n) => <option key={n} value={n}>{n} period{n > 1 ? "s" : ""} · lock {ada(amount * BigInt(n) + MIN_RESERVE)} ADA</option>)}
          </select>
        </label>
        <ul style={{ listStyle: "none", padding: 0, margin: "22px 0", display: "grid", gap: 10, color: "#c9c9c3", fontSize: 15 }}>
          <li><Check size={16} className="acid" /> Merchant can pull {ada(amount)} ADA once per period, never more</li>
          <li><Check size={16} className="acid" /> Cancel any time and get the remainder back</li>
          <li><Check size={16} className="acid" /> No fee for subscribers</li>
        </ul>
        {!api ? <WalletButton /> : (
          <button className="btn primary" style={{ width: "100%", justifyContent: "center" }} disabled={!!tx.busy || !!tx.txHash}
            onClick={() => tx.run("Subscribing", async () => { rememberAddress(keyHashOf(plan.m), plan.m); return (await recur(api)!.subscribe({ merchant: keyHashOf(plan.m), amount, period: plan.p, firstCollect: Date.now(), deposit })).built; })}>
            {tx.txHash ? "Subscribed" : `Subscribe · lock ${ada(deposit)} ADA`}
          </button>
        )}
        <div style={{ marginTop: 14 }}><TxStatus {...tx} /></div>
        <p className="muted" style={{ fontSize: 13, marginTop: 18, display: "flex", gap: 8 }}><ShieldCheck size={16} /> Enforced by the Recur validator on Cardano preprod.</p>
      </div>
    </div>
  );
}
