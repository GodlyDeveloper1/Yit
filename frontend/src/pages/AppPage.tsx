import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Link2, Plus, RefreshCw } from "lucide-react";
import { keyHashOf, MIN_RESERVE, type Subscription } from "recur-off-chain";

import { NotDeployed } from "../components/NotDeployed";
import { TxStatus } from "../components/TxStatus";
import { WalletButton } from "../components/Layout";
import { ada, encodePlan, PERIODS, periodLabel, recur, short } from "../lib/chain";
import { useTx } from "../lib/useTx";
import { useWallet } from "../lib/wallet";

type Tab = "subscribe" | "merchant" | "subscriber";

export default function AppPage() {
  const [tab, setTab] = useState<Tab>("merchant");
  const { api, keyHash } = useWallet();
  const reader = useMemo(() => recur(), []);
  const [subs, setSubs] = useState<Subscription[] | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    if (!reader) return;
    setSubs(await reader.list());
  }, [reader]);
  useEffect(() => { void load(); const id = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(id); }, [load]);

  if (!reader) return <div className="wrap page-head"><h1>App</h1><NotDeployed /></div>;

  return (
    <div className="wrap" style={{ paddingBottom: 100 }}>
      <div className="page-head">
        <span className="kicker">Recur app · preprod</span>
        <h1>Billing, on chain.</h1>
        <p className="muted">Script <code>{short(reader.address, 14)}</code> · Policy <code>{short(reader.policyId, 10)}</code></p>
      </div>
      <div className="tabs">
        <button className={tab === "merchant" ? "on" : ""} onClick={() => setTab("merchant")}>Merchant</button>
        <button className={tab === "subscriber" ? "on" : ""} onClick={() => setTab("subscriber")}>My subscriptions</button>
        <button className={tab === "subscribe" ? "on" : ""} onClick={() => setTab("subscribe")}>New subscription</button>
      </div>
      {!api ? (
        <div className="empty"><p>Connect a wallet to continue.</p><WalletButton /></div>
      ) : tab === "subscribe" ? (
        <SubscribeForm onDone={load} />
      ) : tab === "merchant" ? (
        <Merchant subs={(subs ?? []).filter((s) => s.terms.merchant === keyHash)} others={(subs ?? []).filter((s) => s.terms.merchant !== keyHash)} now={now} reload={load} />
      ) : (
        <Subscriber subs={(subs ?? []).filter((s) => s.terms.subscriber === keyHash)} now={now} reload={load} />
      )}
    </div>
  );
}

function SubscribeForm({ onDone, preset }: { onDone: () => void; preset?: { merchant: string; amount: string; period: number } }) {
  const { api } = useWallet();
  const [merchant, setMerchant] = useState(preset?.merchant ?? "");
  const [amount, setAmount] = useState(preset?.amount ?? "5");
  const [period, setPeriod] = useState(preset?.period ?? PERIODS[0].ms);
  const [periods, setPeriods] = useState("3");
  const tx = useTx();
  const lovelace = BigInt(Math.round(Number(amount || 0) * 1_000_000));
  const deposit = lovelace * BigInt(Math.max(1, Number(periods) || 1)) + MIN_RESERVE;
  const submit = () => tx.run("Subscribing", async () => {
    const mk = merchant.startsWith("addr") ? keyHashOf(merchant.trim()) : merchant.trim();
    const c = recur(api!)!;
    const r = await c.subscribe({ merchant: mk, amount: lovelace, period, firstCollect: Date.now(), deposit });
    return r.built;
  }, onDone);
  return (
    <div className="grid g2" style={{ gap: 28 }}>
      <div className="card form">
        <label>Merchant address<input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="addr_test1…" /></label>
        <label>Amount per period (ADA)<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
        <label>Period<select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>{PERIODS.map((p) => <option key={p.ms} value={p.ms}>{p.label}</option>)}</select></label>
        <label>Periods to prefund<input value={periods} onChange={(e) => setPeriods(e.target.value)} inputMode="numeric" /></label>
        <button className="btn primary" disabled={!!tx.busy || !merchant || lovelace < 2_000_000n} onClick={submit}><Plus /> Lock {ada(deposit)} ADA and subscribe</button>
        <TxStatus {...tx} />
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>What you're agreeing to</h3>
        <p>The merchant can collect <b className="acid">{ada(lovelace)} ADA</b> {periodLabel(period).toLowerCase()}, starting now. Never more, never early.</p>
        <p style={{ marginTop: 12 }}>You lock {ada(deposit)} ADA: {periods} period(s) plus a 2 ADA reserve that always comes back to you.</p>
        <p style={{ marginTop: 12 }}>You can cancel at any time and take the remainder back. A 0.5% protocol fee (minimum 1 ADA, capped at 25 ADA) comes out of each collection on the merchant's side.</p>
      </div>
    </div>
  );
}
export { SubscribeForm };

function Merchant({ subs, others, now, reload }: { subs: Subscription[]; others: Subscription[]; now: number; reload: () => void }) {
  const { api, address } = useWallet();
  const tx = useTx();
  const [name, setName] = useState("Pro plan");
  const [amount, setAmount] = useState("5");
  const [period, setPeriod] = useState(PERIODS[0].ms);
  const link = address ? `${location.origin}/pay/${encodePlan({ m: address, a: amount, p: period, n: name })}` : "";
  const due = subs.filter((s) => s.terms.nextCollect <= now && s.lovelace - s.terms.amount >= MIN_RESERVE);
  const collect = (s: Subscription) => tx.run("Collecting", () => recur(api!)!.collect(s, Date.now(), knownAddress(s.terms.merchant)), () => setTimeout(reload, 25_000));
  const keeperDue = others.filter((s) => s.terms.nextCollect <= now && s.lovelace - s.terms.amount >= MIN_RESERVE);
  const mrr = subs.reduce((t, s) => t + Number(s.terms.amount) * (2_592_000_000 / s.terms.period), 0);
  return (
    <>
      <div className="grid g3" style={{ marginBottom: 24 }}>
        <div className="card stat"><div className="n">{subs.length}</div><div className="l">Active subscribers</div></div>
        <div className="card stat"><div className="n acid">{due.length}</div><div className="l">Due now</div></div>
        <div className="card stat"><div className="n">{ada(Math.round(mrr))}</div><div className="l">ADA per 30 days (run rate)</div></div>
      </div>
      <div className="grid g2" style={{ gap: 24, marginBottom: 24 }}>
        <div className="card form">
          <h3 style={{ margin: 0 }}><Link2 size={18} /> Checkout link</h3>
          <label>Plan name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Price per period (ADA)<input value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label>Period<select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>{PERIODS.map((p) => <option key={p.ms} value={p.ms}>{p.label}</option>)}</select></label>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Share this link</h3>
          <p>Customers connect a wallet and subscribe in two clicks. It pays to your connected address.</p>
          <pre className="code" style={{ marginTop: 14 }}>{link}</pre>
          <div className="cta-row" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => navigator.clipboard.writeText(link)}><Copy /> Copy</button>
            <a className="btn ghost" href={link} target="_blank" rel="noreferrer">Preview</a>
          </div>
        </div>
      </div>
      <div className="card">
        <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Your subscribers</h3>
          <button className="btn ghost" style={{ marginLeft: "auto" }} onClick={reload}><RefreshCw /> Refresh</button>
        </div>
        <TxStatus {...tx} />
        {subs.length === 0 ? <div className="empty" style={{ marginTop: 12 }}>No subscribers yet. Share your checkout link.</div> : (
          <table><thead><tr><th>Subscription</th><th>Amount</th><th>Period</th><th>Balance</th><th>Next collect</th><th /></tr></thead><tbody>
            {subs.map((s) => {
              const isDue = s.terms.nextCollect <= now;
              const funded = s.lovelace - s.terms.amount >= MIN_RESERVE;
              return (
                <tr key={s.id}>
                  <td className="mono">{short(s.id, 6)}</td><td className="mono">{ada(s.terms.amount)} ADA</td><td>{periodLabel(s.terms.period)}</td><td className="mono">{ada(s.lovelace)}</td>
                  <td>{isDue ? <span className="pill due">Due</span> : <span className="mono muted">{new Date(s.terms.nextCollect).toLocaleString()}</span>}</td>
                  <td style={{ textAlign: "right" }}>{isDue && funded ? <button className="btn primary" disabled={!!tx.busy} onClick={() => collect(s)}>Collect</button> : !funded ? <span className="muted" style={{ fontSize: 13 }}>Needs top-up</span> : null}</td>
                </tr>
              );
            })}
          </tbody></table>
        )}
      </div>
      <div className="card" style={{ marginTop: 24 }}>
        <h3 style={{ marginTop: 0 }}>Due across the protocol</h3>
        <p>Collection is permissionless: anyone can run it (a keeper), and the money can only go to that subscription's merchant and the fee address.</p>
        {keeperDue.length === 0 ? <div className="empty" style={{ marginTop: 12 }}>Nothing due right now.</div> : (
          <table><thead><tr><th>Subscription</th><th>Merchant</th><th>Amount</th><th>Balance</th><th /></tr></thead><tbody>
            {keeperDue.map((s) => (
              <tr key={s.id}><td className="mono">{short(s.id, 6)}</td><td className="mono">{short(s.terms.merchant, 6)}</td><td className="mono">{ada(s.terms.amount)} ADA</td><td className="mono">{ada(s.lovelace)}</td>
                <td style={{ textAlign: "right" }}><button className="btn primary" disabled={!!tx.busy} onClick={() => collect(s)}>Collect for merchant</button></td></tr>
            ))}
          </tbody></table>
        )}
      </div>
    </>
  );
}

/** Merchant addresses seen in checkout links, so keeper payouts land on the merchant's full wallet address. */
export function rememberAddress(keyHash: string, address: string) {
  try { localStorage.setItem(`recur.addr.${keyHash}`, address); } catch { /* storage unavailable */ }
}
function knownAddress(keyHash: string): string | undefined {
  try { return localStorage.getItem(`recur.addr.${keyHash}`) ?? undefined; } catch { return undefined; }
}

function Subscriber({ subs, now, reload }: { subs: Subscription[]; now: number; reload: () => void }) {
  const { api } = useWallet();
  const tx = useTx();
  const [add, setAdd] = useState("10");
  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>Your subscriptions</h3>
        <button className="btn ghost" style={{ marginLeft: "auto" }} onClick={reload}><RefreshCw /> Refresh</button>
      </div>
      <TxStatus {...tx} />
      {subs.length === 0 ? <div className="empty" style={{ marginTop: 12 }}>You have no active subscriptions.</div> : (
        <>
          <label style={{ maxWidth: 220, margin: "14px 0" }}>Top-up amount (ADA)<input value={add} onChange={(e) => setAdd(e.target.value)} /></label>
          <table><thead><tr><th>Merchant</th><th>Amount</th><th>Period</th><th>Balance</th><th>Periods left</th><th>Next</th><th /></tr></thead><tbody>
            {subs.map((s) => (
              <tr key={s.id}>
                <td className="mono">{short(s.terms.merchant, 6)}</td><td className="mono">{ada(s.terms.amount)}</td><td>{periodLabel(s.terms.period)}</td><td className="mono">{ada(s.lovelace)}</td>
                <td className="mono">{Number((s.lovelace - MIN_RESERVE) / s.terms.amount)}</td>
                <td>{s.terms.nextCollect <= now ? <span className="pill due">Due</span> : <span className="mono muted">{new Date(s.terms.nextCollect).toLocaleString()}</span>}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button className="btn" disabled={!!tx.busy} onClick={() => tx.run("Topping up", () => recur(api!)!.topUp(s, BigInt(Math.round(Number(add) * 1e6))), () => setTimeout(reload, 25_000))}>Top up</button>{" "}
                  <button className="btn danger" disabled={!!tx.busy} onClick={() => tx.run("Cancelling", () => recur(api!)!.cancel(s), () => setTimeout(reload, 25_000))}>Cancel</button>
                </td>
              </tr>
            ))}
          </tbody></table>
        </>
      )}
    </div>
  );
}
