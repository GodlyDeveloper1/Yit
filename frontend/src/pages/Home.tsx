import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, Fingerprint, HandCoins, Lock, Repeat, ShieldCheck, Store, Undo2 } from "lucide-react";

import Hero3D from "../components/Hero3D";
import { Reveal } from "../components/Reveal";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function SignatureStrip() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % 26), 420);
    return () => clearInterval(id);
  }, []);
  const recur = step >= 13;
  return (
    <div>
      <div className="sigstrip">
        {MONTHS.map((m, i) => {
          const lit = recur ? i < step - 13 : i < step;
          return <div key={m} className={`sig ${lit ? (recur ? "ok" : "on") : ""}`}>{lit ? (recur ? "AUTO" : "SIGN") : m}</div>;
        })}
      </div>
      <p className="mono muted" style={{ marginTop: 16, fontSize: 13 }}>
        {recur ? "With Recur: sign once. The merchant collects each period; you can cancel any time." : "Today: one manual signature, every month, forever."}
      </p>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <header className="hero">
        <Hero3D />
        <div className="wrap">
          <span className="eyebrow"><i /> Live on Cardano preprod</span>
          <h1 className="display">Subscriptions, <em>finally</em> on Cardano.</h1>
          <p className="lede">Lock once, pay every period, cancel any time. Merchants pull exactly what you agreed to, and the chain enforces it.</p>
          <div className="cta-row">
            <Link to="/app" className="btn primary">Launch the app <ArrowRight /></Link>
            <Link to="/proof" className="btn">See live proof</Link>
          </div>
        </div>
      </header>

      <div className="marquee"><div className="track">
        {[...Array(2)].flatMap((_, k) => ["SaaS", "Creators", "DAOs", "Payroll", "Memberships", "AI agents", "API metering", "Newsletters"].map((t) => <span key={t + k}>{t}</span>))}
      </div></div>

      <section className="block">
        <div className="wrap">
          <Reveal><span className="kicker">The problem</span></Reveal>
          <Reveal delay={1}><h2 className="title">Cardano can't do subscriptions. Every month, a new signature.</h2></Reveal>
          <Reveal delay={2}><p className="lede muted">Cardano has no recurring "pull" payment. So SaaS billing, salaries, memberships and AI agents paying for tools all need a human to approve each payment, every period. Most people give up and use a card.</p></Reveal>
          <Reveal delay={3}><SignatureStrip /></Reveal>
        </div>
      </section>

      <section className="block">
        <div className="wrap">
          <Reveal><span className="kicker">How it works</span></Reveal>
          <Reveal delay={1}><h2 className="title">One validator. Four moves.</h2></Reveal>
          <div className="grid g4" style={{ marginTop: 40 }}>
            {[
              { i: Lock, t: "Subscribe", d: "Lock ADA with your terms and mint a subscription NFT. One signature." },
              { i: HandCoins, t: "Collect", d: "Once per period, the merchant pulls exactly the agreed amount. Not a lovelace more." },
              { i: Repeat, t: "Top up", d: "Add funds whenever you like. The terms can't change." },
              { i: Undo2, t: "Cancel", d: "Take the remainder back any time. Even if the protocol is paused." },
            ].map((s, k) => (
              <Reveal key={s.t} delay={(k % 4) as 0 | 1 | 2 | 3}>
                <div className="card" style={{ height: "100%" }}>
                  <div className="icon-chip"><s.i /></div>
                  <h3>{s.t}</h3><p>{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="block">
        <div className="wrap grid g2" style={{ alignItems: "center", gap: 48 }}>
          <div>
            <Reveal><span className="kicker">Built for agents</span></Reveal>
            <Reveal delay={1}><h2 className="title">Give your AI agent a budget, not your keys.</h2></Reveal>
            <Reveal delay={2}><p className="lede muted">An agent subscribes to the APIs and tools it needs. Its per-period cap is written on chain, so it pays for what it uses without a human approving every month, and it can't overspend.</p></Reveal>
            <Reveal delay={3}><div className="cta-row"><Link to="/agents" className="btn">Agent integration <ArrowRight /></Link></div></Reveal>
          </div>
          <Reveal delay={2}>
            <pre className="code">{`// agent pays for a tool, 5 ADA / day, hard cap on chain
const { built } = await recur.subscribe({
  merchant: TOOL_KEY_HASH,
  amount: 5_000_000n,
  period: 86_400_000,
  firstCollect: Date.now(),
  deposit: 152_000_000n, // 30 days + reserve
});
await built.sign(); await built.submit();`}</pre>
          </Reveal>
        </div>
      </section>

      <section className="block">
        <div className="wrap">
          <Reveal><span className="kicker">Why trust it</span></Reveal>
          <Reveal delay={1}><h2 className="title">Every rule enforced on chain, every rule tested.</h2></Reveal>
          <div className="grid g3" style={{ marginTop: 40 }}>
            {[
              { i: CalendarClock, t: "No early or double collects", d: "Validity range must start after the due time. Each collect advances it one period." },
              { i: Fingerprint, t: "No spoofed subscriptions", d: "Only UTxOs carrying a Recur NFT count. The NFT is minted only with valid terms." },
              { i: ShieldCheck, t: "No value stealing", d: "One subscription per transaction, exact continuing output, merchant and fee paid." },
            ].map((s, k) => (
              <Reveal key={s.t} delay={(k % 4) as 0 | 1 | 2 | 3}><div className="card" style={{ height: "100%" }}><div className="icon-chip"><s.i /></div><h3>{s.t}</h3><p>{s.d}</p></div></Reveal>
            ))}
          </div>
          <Reveal delay={2}><div className="cta-row"><Link to="/security" className="btn">Read the security model <ArrowRight /></Link><Link to="/merchants" className="btn ghost"><Store /> For merchants</Link></div></Reveal>
        </div>
      </section>
    </>
  );
}
