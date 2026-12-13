# Recur security model

Recur is one Aiken multi-purpose validator (`on-chain/validators/recur.ak`):
the **spend** handler guards subscription UTxOs and the **mint** handler is the
subscription-NFT policy (same hash). **Status: not audited; preprod only.**

## Rules, enforcement and tests

| # | Rule | How it's enforced | Tests (`aiken check`) |
|---|---|---|---|
| 1 | Collect only when due | `validity_range.lower_bound` must be `Finite(now)` with `now ≥ next_collect` | `collect_fails_early`, `collect_fails_without_lower_bound` |
| 2 | One collect per period | continuing datum must equal `{..d, next_collect: next_collect + period}` | `collect_fails_double_collect_same_period`, `collect_fails_without_advancing_next_collect` |
| 3 | Never more than `amount` | continuing lovelace ≥ input lovelace − amount | `collect_fails_over_collect` |
| 4 | Pay the right merchant | Σ outputs to `merchant` payment key ≥ amount − fee | `collect_fails_wrong_merchant` |
| 5 | Terms immutable | continuing datum compared as a whole on Collect and TopUp | `collect_fails_datum_tampering_merchant`, `collect_fails_datum_tampering_amount`, `topup_fails_changing_datum` |
| 6 | No value stealing | exactly one Recur input per tx (no double satisfaction); exactly one continuing output at the *same address* (stake part included); it holds only ADA + the NFT | `collect_fails_value_stealing_second_subscription`, `collect_fails_value_stealing_redirected_stake`, `collect_fails_value_stealing_extra_token_out` |
| 7 | Fee paid, can't be lowered | fee output to `fee_vkh` ≥ `clamp(amount·bps/10000, 1, 25 ADA)`; at subscribe `fee_vkh` = parameter and `min_fee_bps ≤ bps ≤ 1000` | `collect_fails_fee_absent`, `collect_fails_fee_too_low`, `subscribe_fails_fee_bps_too_low`, `subscribe_fails_fee_bps_too_high`, `subscribe_fails_wrong_fee_address`, `fee_is_clamped` |
| 8 | Only the subscriber cancels | subscriber in `extra_signatories` and NFT burned | `cancel_fails_by_non_subscriber`, `cancel_fails_by_merchant`, `cancel_fails_without_burning_nft` |
| 9 | No datum spoofing | spending requires exactly one Recur NFT in the input; the NFT is minted only by `Subscribe`, to the script, with valid terms, named from a spent seed | `spoofed_utxo_without_nft_is_rejected`, `subscribe_fails_nft_sent_to_wallet`, `subscribe_fails_forged_token_name`, `subscribe_fails_minting_two`, `subscribe_fails_without_seed_input` |
| 10 | Valid terms only | amount ≥ 2 ADA, period ≥ 60 s, deposit ≥ amount + 2 ADA, no extra tokens, subscriber signs | `subscribe_fails_amount_too_small`, `subscribe_fails_period_too_short`, `subscribe_fails_underfunded`, `subscribe_fails_with_extra_tokens`, `subscribe_fails_without_subscriber_signature` |
| 11 | Pause can't trap funds | Settings (contracts-library) read only by Subscribe and Collect | `subscribe_fails_when_paused`, `collect_fails_when_paused`, `cancel_ok_any_time_even_paused` |
| 12 | NFT burn only via Cancel | `Close` mint allows negative quantities only; burning requires spending the UTxO | `close_mint_allows_burn_only`, `close_mint_cannot_mint` |

The devnet end-to-end test (`off-chain/src/contract.integration.test.ts`)
repeats rules 2, 8 and 11 against a real ledger, and checks that the merchant
and fee address are actually paid.

## Known limits

- Not audited. The contracts-library is itself a beta.
- Missed periods accrue: a merchant who skipped three periods may collect three times back-to-back. That's what the subscriber agreed to; cancel stops it.
- ADA only. Stablecoins are on the roadmap.
- The Settings admin key can pause Subscribe/Collect. It cannot move funds or block Cancel/TopUp.
- Collect is permissionless by design (keepers). Funds can only go to the merchant and fee keys.
- Seed output index must be < 256 (the SDK chooses such a seed).
- If a subscription's balance falls below `amount + 2 ADA`, collection stops until the subscriber tops up (the 2 ADA reserve keeps the UTxO above the ledger minimum).
