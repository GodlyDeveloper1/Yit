import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot, Briefcase, Building2, Coins, FileCode2, Gauge, Mail, Newspaper, Repeat, Users, Wallet, Wrench } from "lucide-react";

import { Reveal } from "../components/Reveal";
import { DEPLOYMENT, recur } from "../lib/chain";

function Head({ k, t, d }: { k: string; t: string; d: string }) {
  return (
    <div className="page-head">
      <Reveal><span className="kicker">{k}</span></Reveal>
      <Reveal delay={1}><h1>{t}</h1></Reveal>
      <Reveal delay={2}><p className="lede muted" style={{ maxWidth: "52ch" }}>{d}</p></Reveal>
    </div>
  );
}
function Cards({ items }: { items: { i: typeof Bot; t: string; d: string }[] }) {
  return (
    <div className="grid g3" style={{ margin: "30px 0 60px" }}>
      {items.map((s, k) => <Reveal key={s.t} delay={(k % 4) as 0 | 1 | 2 | 3}><div className="card" style={{ height: "100%" }}><div className="icon-chip"><s.i /></div><h3>{s.t}</h3><p>{s.d}</p></div></Reveal>)}
    </div>
  );
}
const Page = ({ children }: { children: ReactNode }) => <div className="wrap" style={{ paddingBottom: 120 }}>{children}</div>;

export function Merchants() {
  return <Page>
    <Head k="For merchants" t="Get paid every period, without chasing anyone." d="Create a plan, share a checkout link, collect when it's due. Customers sign once; the chain guarantees the amount and the schedule." />
    <Cards items={[
      { i: Building2, t: "SaaS", d: "Monthly or annual plans paid in ADA, collected on schedule. No card processor, no chargebacks." },
      { i: Newspaper, t: "Creators", d: "Memberships for newsletters, communities and courses. Fans subscribe in two clicks." },
      { i: Users, t: "DAOs", d: "Contributor stipends and recurring grants that pay out per period, cancellable by the treasury key." },
      { i: Briefcase, t: "Payroll", d: "An employer funds a salary stream; the employee collects each period. Transparent on chain." },
      { i: Repeat, t: "Memberships", d: "Gyms, clubs and co-working spaces with recurring dues and a live view of who's paid." },
      { i: Wrench, t: "Keepers", d: "Collection is permissionless: any bot can trigger it, and the money still only goes to you." },
    ]} />
    <Link to="/app" className="btn primary">Create a checkout link <ArrowRight /></Link>
  </Page>;
}

export function Subscribers() {
  return <Page>
    <Head k="For subscribers" t="You stay in control of your money." d="Your ADA sits in a script only the rules can move. The merchant can take the agreed amount once per period. You can leave whenever you want." />
    <Cards items={[
      { i: Gauge, t: "Hard caps", d: "The amount per period is fixed when you subscribe. Nobody can raise it." },
      { i: Wallet, t: "Cancel any time", d: "One signature returns everything left, even if the protocol is paused." },
      { i: Coins, t: "Free for you", d: "Subscribers pay no protocol fee; just the normal network fee for their own transactions." },
    ]} />
    <Link to="/app" className="btn primary">Manage subscriptions <ArrowRight /></Link>
  </Page>;
}

export function Agents() {
  return <Page>
    <Head k="For AI agents" t="Let agents pay for tools, within limits you set." d="An agent with its own key subscribes to an API or tool. The per-period amount is a hard cap enforced by the validator, so the agent never needs a human to approve each month and can never overspend." />
    <div className="grid g2" style={{ gap: 24, margin: "30px 0" }}>
      <div className="card"><div className="icon-chip"><FileCode2 /></div><h3>agents.md</h3><p>A skill file any coding or tool-using agent can read: how to subscribe, collect, top up and cancel with the Recur SDK.</p><a className="btn" style={{ marginTop: 16 }} href="/agents.md" target="_blank">Open agents.md</a></div>
      <div className="card"><div className="icon-chip"><Bot /></div><h3>llms.txt</h3><p>A short, machine-readable map of this site and the protocol, for LLM crawlers and agent frameworks.</p><a className="btn" style={{ marginTop: 16 }} href="/llms.txt" target="_blank">Open llms.txt</a></div>
    </div>
    <pre className="code">{`import { RecurContract } from "recur-off-chain";
const recur = new RecurContract({ provider, network: "preprod", wallet: agentWallet, params });
// pay a tool 2 ADA per hour, prefund one day
const { built } = await recur.subscribe({ merchant, amount: 2_000_000n, period: 3_600_000,
  firstCollect: Date.now(), deposit: 50_000_000n });
await built.sign(); await built.submit();`}</pre>
  </Page>;
}

export function Pricing() {
  return <Page>
    <Head k="Pricing" t="Free to subscribe. 0.5% to collect." d="Merchants pay a small protocol fee on each collection. Subscribers pay nothing beyond the normal network fee." />
    <div className="grid g3" style={{ margin: "30px 0" }}>
      <div className="card"><span className="kicker">Subscribers</span><div className="mono" style={{ fontSize: 48, fontWeight: 600 }}>0%</div><p>Lock, top up and cancel with no protocol fee.</p></div>
      <div className="card" style={{ borderColor: "var(--acid)" }}><span className="kicker">Merchants</span><div className="mono" style={{ fontSize: 48, fontWeight: 600 }}>0.5%</div><p>Per collection. Minimum 1 ADA, capped at 25 ADA, so large plans stay cheap.</p></div>
      <div className="card"><span className="kicker">Enterprise</span><div className="mono" style={{ fontSize: 48, fontWeight: 600 }}>Talk</div><p>Volume rates, keeper bots and integration support. <Link className="acid" to="/contact">Contact us</Link>.</p></div>
    </div>
    <p className="muted">The fee rate and fee address are written into each subscription's datum and checked by the validator. They can't be changed after you subscribe.</p>
  </Page>;
}

const RULES: [string, string, string][] = [
  ["Collect only after the due time", "Validity range lower bound must be finite and ≥ next_collect", "collect_fails_early, collect_fails_without_lower_bound"],
  ["One collect per period", "Continuing datum must equal the old one with next_collect + period", "collect_fails_double_collect_same_period, collect_fails_without_advancing_next_collect"],
  ["Never more than the amount", "Continuing output keeps ≥ input − amount", "collect_fails_over_collect"],
  ["Pay the right merchant", "Outputs to the datum's merchant key ≥ amount − fee", "collect_fails_wrong_merchant"],
  ["Terms are immutable", "Continuing datum checked field by field", "collect_fails_datum_tampering_merchant, collect_fails_datum_tampering_amount, topup_fails_changing_datum"],
  ["No value stealing", "Exactly one Recur input per tx; continuing output at the exact same address, holding only the NFT", "collect_fails_value_stealing_second_subscription, collect_fails_value_stealing_redirected_stake, collect_fails_value_stealing_extra_token_out"],
  ["Protocol fee paid", "Fee address receives clamp(amount × bps / 10000, 1, 25 ADA); bps ≥ minimum and fee address fixed by parameter", "collect_fails_fee_absent, collect_fails_fee_too_low, subscribe_fails_fee_bps_too_low, subscribe_fails_wrong_fee_address"],
  ["Only the subscriber cancels", "Subscriber signature + NFT burn", "cancel_fails_by_non_subscriber, cancel_fails_by_merchant, cancel_fails_without_burning_nft"],
  ["No spoofed subscriptions", "Spend requires the state NFT; NFT minted only by Subscribe with valid terms, to the script", "spoofed_utxo_without_nft_is_rejected, subscribe_fails_nft_sent_to_wallet, subscribe_fails_forged_token_name"],
  ["Pause switch can't trap funds", "contracts-library Settings pause gates Subscribe and Collect only", "subscribe_fails_when_paused, collect_fails_when_paused, cancel_ok_any_time_even_paused"],
];

export function Security() {
  return <Page>
    <Head k="Security" t="Every rule, how it's enforced, and the test that proves it." d="Recur is one Aiken validator (spend + mint). 42 on-chain checks run in `just test`, plus a full lifecycle on a local devnet." />
    <div className="card" style={{ overflowX: "auto" }}>
      <table><thead><tr><th>Rule</th><th>How it's enforced</th><th>Tests</th></tr></thead><tbody>
        {RULES.map(([r, h, t]) => <tr key={r}><td><b>{r}</b></td><td className="muted">{h}</td><td className="mono" style={{ fontSize: 12 }}>{t}</td></tr>)}
      </tbody></table>
    </div>
    <div className="prose">
      <h2>Known limits</h2>
      <ul>
        <li>Not audited. Preprod only. The contracts-library is itself a beta.</li>
        <li>Missed periods accrue: if a merchant doesn't collect for three periods, they can collect three times back-to-back, which is what was agreed.</li>
        <li>ADA only for now. Stablecoin support is on the roadmap.</li>
        <li>The Settings admin key can pause new subscriptions and collections. It can't move funds or block cancels.</li>
        <li>A subscription NFT id uses a seed output index below 256; the SDK picks one automatically.</li>
      </ul>
    </div>
  </Page>;
}

export function Docs() {
  const c = recur();
  return <Page>
    <Head k="Docs" t="Integrate Recur." d="Addresses, policy ids and the SDK calls you need." />
    <div className="card" style={{ marginBottom: 24 }}>
      <h3 style={{ marginTop: 0 }}>Preprod deployment</h3>
      {c ? <table><tbody>
        <tr><td>Script address</td><td className="mono">{c.address}</td></tr>
        <tr><td>Subscription NFT policy id</td><td className="mono">{c.policyId}</td></tr>
        <tr><td>Settings NFT policy id</td><td className="mono">{c.params.settings.policyId}</td></tr>
        <tr><td>Settings address</td><td className="mono">{c.params.settings.address}</td></tr>
        <tr><td>Fee key hash</td><td className="mono">{DEPLOYMENT.feeKeyHash}</td></tr>
        <tr><td>Minimum fee</td><td className="mono">{DEPLOYMENT.minFeeBps} bps</td></tr>
      </tbody></table> : <p className="muted">Not deployed yet.</p>}
    </div>
    <div className="prose">
      <h2>Datum</h2>
      <pre className="code">{`SubDatum { subscriber, merchant, amount, period, next_collect, fee_vkh, fee_bps }
Redeemers: mint Subscribe { seed } | Close; spend Collect | TopUp | Cancel`}</pre>
      <h2>SDK</h2>
      <pre className="code">{`const recur = new RecurContract({ provider, network: "preprod", wallet, params });
await recur.subscribe({ merchant, amount, period, firstCollect, deposit });
const subs = await recur.list();           // NFT-verified subscriptions
await recur.collect(sub, Date.now());      // anyone can call; pays merchant + fee
await recur.topUp(sub, 10_000_000n);
await recur.cancel(sub);                   // subscriber only`}</pre>
      <h2>Checkout links</h2>
      <p>A link is <code>/pay/&lt;base64url(JSON)&gt;</code> with <code>{`{ m: merchantAddress, a: adaPerPeriod, p: periodMs, n: planName }`}</code>. No server needed.</p>
      <p>Source: <a className="acid" href="https://github.com/GodlyDeveloper1/Yit" target="_blank" rel="noreferrer">github.com/GodlyDeveloper1/Yit</a></p>
    </div>
  </Page>;
}

export function About() {
  return <Page>
    <Head k="About" t="Diaguren Labs, Lagos." d="We build fast, scalable software for businesses. Recur is our answer to a gap every Cardano builder hits: you can't charge a subscription." />
    <div className="prose">
      <p>Diaguren Labs (RC 9187158) is a software company based in Lagos, Nigeria, led by Oladokun Olumide. We build for users everywhere: Recur works the same for a SaaS in Berlin, a creator in São Paulo and an AI agent running in a data centre.</p>
      <p>Recur was built for the Cardano DevX Hackathon on the cardano-init stack (Aiken, MeshJS, Yaci DevKit) with IOG's contracts-library.</p>
    </div>
  </Page>;
}

export function Contact() {
  return <Page>
    <Head k="Contact" t="Talk to us." d="Integrations, partnerships, or a bug to report." />
    <div className="grid g2" style={{ gap: 20 }}>
      <a className="card" href="mailto:godlydeveloper1@gmail.com"><div className="icon-chip"><Mail /></div><h3>Email</h3><p className="mono">godlydeveloper1@gmail.com</p></a>
      <a className="card" href="https://x.com/DiagurenDev" target="_blank" rel="noreferrer"><div className="icon-chip"><Bot /></div><h3>X</h3><p className="mono">@DiagurenDev</p></a>
    </div>
  </Page>;
}

export function Terms() {
  return <Page><Head k="Legal" t="Terms of use." d="Last updated 13 December 2026." /><div className="prose">
    <p>Recur is experimental software provided by Diaguren Labs "as is", without warranty. It currently runs on the Cardano preprod test network, where tokens have no value.</p>
    <p>Recur is non-custodial: funds are held by an on-chain script, not by Diaguren Labs. You are responsible for your wallet, your keys and the transactions you sign. Merchants are responsible for what they sell.</p>
    <p>The protocol fee is set in each subscription's terms at the time you subscribe. The software has not been audited; don't use it with funds you can't afford to lose.</p>
  </div></Page>;
}

export function Privacy() {
  return <Page><Head k="Legal" t="Privacy." d="Last updated 13 December 2026." /><div className="prose">
    <p>We don't run a backend and don't collect personal data. The app talks directly to your wallet and to a public Cardano data provider (Blockfrost or Koios).</p>
    <p>Everything you do on Recur is a public blockchain transaction, visible to anyone. Your browser stores which wallet you last connected, locally, so we can reconnect you.</p>
    <p>Fonts are loaded from Google Fonts. Questions: godlydeveloper1@gmail.com.</p>
  </div></Page>;
}
