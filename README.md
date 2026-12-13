# Recur — subscriptions on Cardano

> **Repository:** `Yit` (registered hackathon repo). **Product:** **Recur**.
> Built for the **Cardano DevX Hackathon** (IOG × AlwaysTrue, December 2026).
> **Live app (preprod):** https://recur-blond.vercel.app · [live proof](https://recur-blond.vercel.app/proof)

Cardano has no recurring "pull" payment. Every month needs a new manual
signature, so SaaS billing, salaries, memberships and AI agents paying for tools
can't run on it. **Recur fixes that:** a subscriber locks ADA once with fixed
terms; the merchant can collect exactly the agreed amount once per period; the
subscriber can top up or cancel at any time. One Aiken validator enforces it,
and a subscription NFT identifies every real subscription.

## Team

| Member | Role |
|---|---|
| **Oladokun Olumide** | Lead developer (on-chain, off-chain, app) |
| **Diaguren Labs** (Lagos, RC 9187158) | Company behind Recur |

Contact: godlydeveloper1@gmail.com · X [@DiagurenDev](https://x.com/DiagurenDev)

## How it works

```
 subscriber ──Subscribe (mint NFT)──▶ [ Recur script UTxO: ADA + NFT + terms ]
                                          │        ▲
              merchant / keeper ──Collect─┤        └── TopUp (anyone, terms fixed)
                 pays: merchant (amount − fee) + fee address (fee)
                 keeps: input − amount, next_collect += period
              subscriber ──Cancel (burn NFT)──▶ remainder back to subscriber
```

- **Datum:** `SubDatum { subscriber, merchant, amount, period, next_collect, fee_vkh, fee_bps }`
- **Mint redeemers:** `Subscribe { seed }` · `Close` · **Spend redeemers:** `Collect` · `TopUp` · `Cancel`
- **NFT name:** `blake2b_224(seed.output_index ++ seed.tx_id)`; the policy id equals the script hash.
- **Protocol fee:** `clamp(amount × fee_bps / 10000, 1 ADA, 25 ADA)` per collection, paid out of the collected amount; free for subscribers.
- **Pause switch:** a contracts-library **Settings** instance, read as a reference input. Pausing stops new subscriptions and collections, **never** cancels or top-ups.
- **AI agents:** an agent can be the subscriber. `amount` per `period` is a hard, on-chain spending cap, so it pays for APIs/tools without a human signing each period. See [`frontend/public/agents.md`](frontend/public/agents.md) and [`llms.txt`](frontend/public/llms.txt).

Full spec: [`spec/recur.md`](spec/recur.md) · Security model: [`SECURITY.md`](SECURITY.md)

## Preprod deployment

| Item | Value |
|---|---|
| Recur script address | [`addr_test1wp7nkzq0tu98hz9fgt9ge7nh4raxxlsrhp2tpv2rwfndulg5l74ew`](https://preprod.cardanoscan.io/address/addr_test1wp7nkzq0tu98hz9fgt9ge7nh4raxxlsrhp2tpv2rwfndulg5l74ew) |
| Subscription NFT policy id (= Recur script hash) | [`7d3b080f5f0a7b88a942ca8cfa77a8fa637e03b854b0b1437266de7d`](https://preprod.cardanoscan.io/tokenPolicy/7d3b080f5f0a7b88a942ca8cfa77a8fa637e03b854b0b1437266de7d) |
| contracts-library Settings NFT policy id | [`f74ba246d68d18a25168031ea4e621fe201986061c8f2644eda6e8e6`](https://preprod.cardanoscan.io/tokenPolicy/f74ba246d68d18a25168031ea4e621fe201986061c8f2644eda6e8e6) |
| Settings address | `addr_test1wrm5hgjx66x33gj3dqp3af8xy8lzqxvxqcwg7fjyaknw3es2wvd77` |
| Settings launch tx | [`fc876b623804cffb548fa3a70c7b563315874d73fd7b3a7429d71eddc43ed4c4`](https://preprod.cardanoscan.io/transaction/fc876b623804cffb548fa3a70c7b563315874d73fd7b3a7429d71eddc43ed4c4) |
| Fee key hash / min fee | `3bd234ce1af3faee6276474b1b401bb5d40336d2b569822aa4391bcd` / 50 bps |

All values are also in [`frontend/src/deployment.json`](frontend/src/deployment.json). The
Recur validator is parameterised (Settings NFT, fee key, min fee), so its
address and policy id are derived from these values; no separate script
deployment transaction is needed.

### Real preprod activity

| What | Transaction |
|---|---|
| Launch contracts-library Settings (pause switch) | [`fc876b62…c4c4`](https://preprod.cardanoscan.io/transaction/fc876b623804cffb548fa3a70c7b563315874d73fd7b3a7429d71eddc43ed4c4) |
| Subscribe: "Pro plan", 5 ADA / period, 17 ADA locked | [`cd9fd16c…2847`](https://preprod.cardanoscan.io/transaction/cd9fd16c43944846f58a685c18544416a85e7f72318d22432ced6fe9cbdb2847) |
| Collect #1: merchant +4 ADA, fee +1 ADA, 12 ADA stays | [`795afecf…5808`](https://preprod.cardanoscan.io/transaction/795afecf6c26f5d4b84a17126554c8deba9646eb0a108d40e00686bc951c5808) |
| Collect #2 (next period): merchant +4 ADA, fee +1 ADA, 7 ADA stays | [`b634398c…3bea`](https://preprod.cardanoscan.io/transaction/b634398c978c78954ad09907e48433e0ec038c56984dfa1e2b4d9b4a4c9f3bea) |
| Subscribe via checkout link: "Agent API access", 2 ADA / period | [`0fa3fca7…8778`](https://preprod.cardanoscan.io/transaction/0fa3fca7548a4c96afbe3e1ffe2e339d50fc3192190e1651ad3f76a8bb768778) |

Live data: the app's **/proof** page reads every subscription and protocol
transaction from preprod.

## Run it

Prerequisites: Node ≥ 22, [`just`](https://just.systems), Aiken v1.1.24
(`cardano-init doctor` lists anything missing). For the devnet stage of
`just test`: [Yaci DevKit](https://devkit.yaci.xyz) (`npm i -g @bloxbean/yaci-devkit@0.12`).

```bash
just build   # Aiken validator → blueprint/plutus.json → MeshJS SDK
just test    # 42 on-chain checks, off-chain unit tests, devnet end-to-end test
```

**Web app (preprod), one command:**

```bash
cp frontend/.env.example frontend/.env   # optional: Koios token or Blockfrost key; empty = Koios public API
just app                                 # http://localhost:5173
```

Connect Eternl, Lace, Nami or Typhon (set to **Preprod**, collateral set).
Merchants create a checkout link at **/app → Merchant**; customers subscribe
at **/pay/&lt;plan&gt;** in two clicks.

> **Intel Macs:** Yaci DevKit's npm build ships Apple-Silicon/Linux binaries
> only, so the devnet stage of `just test` needs an Apple-Silicon Mac or Linux
> x64 (we ran it on Linux x64). Aiken on Intel Macs: `cargo install aiken --version 1.1.24 --locked`.

No private keys or seed phrases are used anywhere: preprod transactions are
signed in a browser wallet, and the devnet test generates throwaway wallets in
memory.

## Tests

| Suite | What it covers | Where |
|---|---|---|
| On-chain (Aiken, 42 checks) | Happy paths + early collect, double collect, over-collect, wrong merchant, datum tampering, value stealing (double satisfaction, redirected stake, NFT walk-out), cancel by non-subscriber/merchant, fee absent/too low, wrong fee address, paused, spoofed UTxO, forged NFT name | `on-chain/validators/recur.ak` |
| Off-chain unit (vitest) | Fee schedule, NFT-name vector shared with Aiken, datum round trip, address encoding, script derivation | `off-chain/src/contract.test.ts` |
| Devnet end-to-end (Yaci) | Launch Settings → subscribe → collect (merchant + fee paid) → double collect rejected → attacker cancel rejected → top up → pause blocks collect → cancel while paused | `off-chain/src/contract.integration.test.ts` |

## Repository layout

```
on-chain/    Aiken validator (recur.ak) + contracts-library Settings reader
off-chain/   MeshJS SDK: RecurContract (subscribe/collect/topUp/cancel/list), Settings bindings
frontend/    Vite + React web app and site (wallet picker, checkout, dashboards, live proof, docs)
devnet/      Yaci DevKit lifecycle (from cardano-init)
spec/        Protocol specification
pitch/       Pitch deck (recur.pdf)
```

## Security notes

Summary (details and the rule → test map in [`SECURITY.md`](SECURITY.md)):
one subscription per transaction (blocks double satisfaction); the state NFT
must be present and stays in the exact continuing output; the continuing datum
is checked field by field; at most `amount` leaves per period, only after
`next_collect`; merchant and fee outputs are checked by payment key; cancel
needs the subscriber's signature and burns the NFT; the pause switch cannot
trap funds. **Not audited; preprod only.**

## What is pre-existing / open source

| Component | Used for | Source |
|---|---|---|
| **cardano-init** 0.6.1 (`--contracts-library`) | Project scaffold: Justfiles, devnet scripts, blueprint bundling, env seam, Settings bindings (`off-chain/src/settings.ts`, `on-chain/lib/protocol_settings.ak`, `on-chain/lib/helpers.ak`) | First commit of this repository |
| **IOG contracts-library** (`contracts-library-aiken` v0.1.0, `@contracts-library/meshjs` 0.2.0) | Settings: the protocol pause switch, launched and changed by propose → apply | Dependency, unmodified |
| Aiken stdlib, MeshJS 2.0.1, Yaci DevKit 0.12 | Language, tx building, devnet | Dependencies |
| React, Vite, three.js, lucide-react, @noble/hashes | Web app, 3D hero, icons, blake2b | Dependencies |

Everything else — the Recur validator and its tests, the Recur SDK
(`off-chain/src/contract.ts`), the devnet end-to-end test, the web app and
site, the spec, and the pitch — was written during the hackathon.

## License

Apache-2.0.
