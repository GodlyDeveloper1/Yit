# Recur — agent skill

Recur lets an agent pay for an API, tool or service on Cardano with a recurring
"pull" subscription. You sign once; the merchant collects a fixed amount once
per period; the amount per period is a hard cap enforced on chain.

## When to use
- You need to pay a provider on a schedule (per hour/day/month) without a
  human approving every payment.
- You want a spending cap your operator can verify on chain.

## Install
```
npm install recur-off-chain @meshsdk/core
```
(`recur-off-chain` is the `off-chain/` package in github.com/GodlyDeveloper1/Yit.)

## Set up
```ts
import { BlockfrostProvider } from "@meshsdk/core";
import { RecurContract, settingsRefFor } from "recur-off-chain";
import deployment from "./deployment.json"; // frontend/src/deployment.json in the repo

const provider = new BlockfrostProvider(process.env.BLOCKFROST_KEY!);
const params = {
  settings: settingsRefFor(deployment.settings, 0),
  feeKeyHash: deployment.feeKeyHash,
  minFeeBps: deployment.minFeeBps,
};
const recur = new RecurContract({ provider, network: "preprod", wallet, params });
```
`wallet` is any CIP-30 API or Mesh wallet holding the agent's key. Never put a
seed phrase in code or logs; load keys from your secret store.

## Actions
| Goal | Call | Who signs |
|---|---|---|
| Start paying | `recur.subscribe({ merchant, amount, period, firstCollect, deposit })` | agent (subscriber) |
| See subscriptions | `recur.list()` | nobody (read) |
| Add funds | `recur.topUp(sub, lovelace)` | anyone |
| Stop paying | `recur.cancel(sub)` | agent (subscriber) |
| Get paid (merchant agents) | `recur.collect(sub, Date.now())` | anyone; funds go only to merchant + fee |

Each call returns a built transaction: `await built.sign(); await built.submit();`.

## Rules the chain enforces
- amount ≥ 2 ADA; period ≥ 60 000 ms; deposit ≥ amount + 2 ADA.
- Merchant collects at most `amount` per period, only after `next_collect`.
- Fee: 0.5% of each collection (min 1 ADA, max 25 ADA), paid by the merchant side.
- Only the subscriber can cancel; cancel works even when the protocol is paused.

## Budgeting tip
deposit = amount × periods_you_want_prefunded + 2 ADA. Top up before
`(balance − 2 ADA) / amount` reaches 0, or the merchant can't collect.
