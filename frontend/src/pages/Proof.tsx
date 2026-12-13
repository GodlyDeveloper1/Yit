import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { Subscription } from "recur-off-chain";

import { NotDeployed } from "../components/NotDeployed";
import { ada, EXPLORER, periodLabel, provider, recur, short, usingBlockfrost } from "../lib/chain";

const koiosToken = (import.meta.env.VITE_KOIOS_TOKEN ?? "").trim();

/** Recent txs at an address via the Koios REST API (no key needed). */
async function koiosTxs(address: string): Promise<TxRow[]> {
  const res = await fetch(`${window.location.origin}/koios/api/v1/address_txs`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", ...(koiosToken ? { authorization: `Bearer ${koiosToken}` } : {}) },
    body: JSON.stringify({ _addresses: [address] }),
  });
  if (!res.ok) throw new Error(`Koios ${res.status}`);
  const rows = (await res.json()) as TxRow[];
  return rows.sort((a, b) => b.block_time - a.block_time).slice(0, 25);
}

type TxRow = { tx_hash: string; block_time: number };

export default function Proof() {
  const c = useMemo(() => recur(), []);
  const [subs, setSubs] = useState<Subscription[] | null>(null);
  const [txs, setTxs] = useState<TxRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!c) return;
    c.list().then(setSubs).catch((e) => setErr(String(e)));
    const history = usingBlockfrost
      ? (provider() as { get: (p: string) => Promise<TxRow[]> }).get(`addresses/${c.address}/transactions?order=desc&count=25`)
      : koiosTxs(c.address);
    history.then(setTxs).catch(() => setTxs([]));
  }, [c]);
  if (!c) return <div className="wrap page-head"><h1>Live proof</h1><NotDeployed /></div>;
  const locked = subs?.reduce((t, s) => t + s.lovelace, 0n) ?? 0n;
  const perPeriod = subs?.reduce((t, s) => t + s.terms.amount, 0n) ?? 0n;
  return (
    <div className="wrap" style={{ paddingBottom: 120 }}>
      <div className="page-head">
        <span className="kicker">Read live from Cardano preprod</span>
        <h1>Live proof.</h1>
        <p className="muted">Nothing on this page is mocked. Every number is read from the chain when you open it.</p>
      </div>
      {err && <div className="notice err">{err}</div>}
      {subs === null ? <div className="empty">Reading the chain…</div> : (
        <>
          <div className="grid g3" style={{ marginBottom: 24 }}>
            <div className="card stat"><div className="n">{subs.length}</div><div className="l">Live subscriptions</div></div>
            <div className="card stat"><div className="n acid">{ada(locked)}</div><div className="l">ADA locked in subscriptions</div></div>
            <div className="card stat"><div className="n">{ada(perPeriod)}</div><div className="l">ADA collectable per period</div></div>
          </div>
          <div className="card" style={{ marginBottom: 24 }}>
            <h3 style={{ marginTop: 0 }}>Subscriptions</h3>
            <p className="mono muted" style={{ fontSize: 13 }}>Script address <a className="acid" href={`${EXPLORER}/address/${c.address}`} target="_blank" rel="noreferrer">{short(c.address, 16)}</a> · NFT policy <a className="acid" href={`${EXPLORER}/policy/${c.policyId}`} target="_blank" rel="noreferrer">{short(c.policyId, 12)}</a></p>
            {subs.length === 0 ? <div className="empty">No live subscriptions yet.</div> : (
              <table><thead><tr><th>NFT</th><th>Subscriber</th><th>Merchant</th><th>Amount</th><th>Period</th><th>Balance</th><th>Next collect</th></tr></thead><tbody>
                {subs.map((s) => (
                  <tr key={s.id}><td className="mono">{short(s.id, 6)}</td><td className="mono">{short(s.terms.subscriber, 5)}</td><td className="mono">{short(s.terms.merchant, 5)}</td><td className="mono">{ada(s.terms.amount)}</td><td>{periodLabel(s.terms.period)}</td><td className="mono">{ada(s.lovelace)}</td><td className="mono muted">{new Date(s.terms.nextCollect).toLocaleString()}</td></tr>
                ))}
              </tbody></table>
            )}
          </div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Recent protocol transactions</h3>
            <p className="muted" style={{ fontSize: 14 }}>Subscribes, collections, top-ups and cancels touching the script.</p>
            {txs === null ? <div className="empty">Loading…</div>
              : txs.length === 0 ? <div className="empty">No transactions yet.</div>
              : <table><thead><tr><th>Transaction</th><th>Time</th><th /></tr></thead><tbody>
                  {txs.map((t) => <tr key={t.tx_hash}><td className="mono">{short(t.tx_hash, 14)}</td><td className="mono muted">{new Date(t.block_time * 1000).toLocaleString()}</td><td style={{ textAlign: "right" }}><a className="btn ghost" href={`${EXPLORER}/tx/${t.tx_hash}`} target="_blank" rel="noreferrer">Explorer <ExternalLink /></a></td></tr>)}
                </tbody></table>}
          </div>
        </>
      )}
    </div>
  );
}
