# Recur protocol specification

## Actors
- **Subscriber** — payment key that funds a subscription and may cancel it (a person or an AI agent).
- **Merchant** — payment key that receives collections.
- **Keeper** — anyone who submits a Collect (often the merchant); gains nothing but can't redirect funds.
- **Protocol** — fee key (`fee_vkh`) and the contracts-library Settings admin key.

## Assets
- **Subscription NFT** — policy = Recur script hash; name = `blake2b_224(output_index ++ tx_id)` of the seed UTxO spent at subscribe. Exactly one per subscription; it lives only in the subscription UTxO.
- **Settings NFT** — from the contracts-library Settings instance; marks the reference input holding `ProtocolSettings { pause_protocol }`.

## Validator parameters
`settings_policy`, `settings_token_name`, `fee_vkh`, `min_fee_bps`.

## Datum
```
SubDatum { subscriber, merchant, amount, period, next_collect, fee_vkh, fee_bps }
```
Constants: `min_amount = 2 ADA`, `min_reserve = 2 ADA`, `min_period = 60 000 ms`, `fee ∈ [1 ADA, 25 ADA]`, `fee_bps ≤ 1000`.

## Transactions
### Subscribe (mint `Subscribe { seed }`)
- Not paused (Settings reference input).
- `seed` is spent; exactly one token of the policy is minted, named from `seed`.
- That token goes to exactly one output, at the script address, holding only ADA + the NFT, no reference script, inline `SubDatum`.
- Terms valid: amount ≥ 2 ADA, period ≥ 1 min, `fee_vkh` = parameter, `min_fee_bps ≤ fee_bps ≤ 1000`, merchant ≠ fee key.
- Output lovelace ≥ amount + 2 ADA. Signed by `subscriber`.

### Collect (spend `Collect`)
- Exactly one Recur input in the tx; it holds exactly one Recur NFT.
- Not paused. Validity lower bound is finite and ≥ `next_collect`.
- Exactly one continuing output at the **same address** with datum `{..d, next_collect: next_collect + period}`, holding only ADA + the NFT, lovelace ≥ input − amount.
- Outputs to `merchant` key ≥ amount − fee; outputs to `fee_vkh` ≥ fee.

### TopUp (spend `TopUp`)
- One Recur input; continuing output at the same address with the **same datum**, only ADA + NFT, more lovelace than before.

### Cancel (spend `Cancel` + mint `Close`)
- Signed by `subscriber`; the NFT is burned (`Close` allows burns only).
- Does not read Settings: works while paused.

## Invariants
1. At most `amount` lovelace leaves a subscription per elapsed period.
2. Terms never change after subscribe.
3. Only the subscriber can end a subscription; the protocol can't freeze funds.
4. A UTxO counts as a subscription only if it carries a Recur NFT.
5. Missed periods accrue (a merchant may catch up on unpaid periods).
