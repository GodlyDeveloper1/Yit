use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash, blake2b_224}
use aiken/interval.{Finite}
use aiken/primitive/bytearray
use cardano/address.{
  Address, Inline, Script, VerificationKey, from_script, from_verification_key,
}
use cardano/assets.{
  AssetName, Assets, PolicyId, add, from_asset, from_lovelace, lovelace_of, quantity_of, tokens,
  without_lovelace,
}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, find_input,
  placeholder,
}
use helpers.{
  mock_input, mock_output_reference, test_settings_policy,
  test_settings_token_name, with_settings,
}
use protocol_settings

// Recur: recurring "pull" payments on Cardano.
//
// One multi-purpose validator. Its hash is both the script address that holds
// every subscription and the policy id of the subscription NFTs, so a UTxO at
// the address is only a real subscription if it carries one of our NFTs, and
// that NFT can only be minted by `Subscribe`, which checks the terms.
//
// The protocol's pause switch lives in IOG's contracts-library Settings
// instance (read as a reference input). Pausing stops new subscriptions and
// collections. It never blocks Cancel or TopUp, so no protocol state can trap a
// subscriber's funds.

/// Terms of one subscription, kept as the inline datum of its UTxO.
pub type SubDatum {
  /// Payment key that funds the subscription and may cancel it. May be an AI
  /// agent's key: `amount` is then its hard per-period spending cap.
  subscriber: VerificationKeyHash,
  /// Payment key that receives each collection.
  merchant: VerificationKeyHash,
  /// Lovelace the merchant may pull per period (gross, fee included).
  amount: Int,
  /// Period length in milliseconds.
  period: Int,
  /// POSIX ms after which the next collection is allowed.
  next_collect: Int,
  /// Protocol fee address (payment key) and rate, fixed at subscribe time.
  fee_vkh: VerificationKeyHash,
  fee_bps: Int,
}

pub type MintAction {
  Subscribe { seed: OutputReference }
  Close
}

pub type SpendAction {
  Collect
  TopUp
  Cancel
}

/// Smallest per-period amount (the merchant must receive at least 1 ADA).
pub const min_amount = 2_000_000

/// Lovelace that must stay locked above one period at subscribe time, so the
/// state UTxO always meets the ledger's minimum.
pub const min_reserve = 2_000_000

/// Shortest allowed period (one minute, so demos and tests can run).
pub const min_period = 60_000

/// Protocol fee bounds per collection.
pub const min_fee = 1_000_000

pub const max_fee = 25_000_000

pub const max_fee_bps = 1_000

/// Fee taken from each collection: `amount * bps / 10000`, clamped to
/// [1 ADA, 25 ADA].
pub fn fee_for(amount: Int, bps: Int) -> Int {
  let f = amount * bps / 10_000
  if f < min_fee {
    min_fee
  } else if f > max_fee {
    max_fee
  } else {
    f
  }
}

/// The subscription NFT name is derived from the UTxO the subscriber spends,
/// so every subscription has a unique, unforgeable id:
/// blake2b_224(output_index as one byte ++ transaction_id).
/// Off-chain picks a seed with output_index < 256.
pub fn token_name_for(seed: OutputReference) -> AssetName {
  blake2b_224(bytearray.push(seed.transaction_id, seed.output_index))
}

/// Total lovelace paid to a payment key across all outputs.
pub fn paid_to(outputs: List<Output>, vkh: VerificationKeyHash) -> Int {
  list.foldl(
    outputs,
    0,
    fn(o, acc) {
      when o.address.payment_credential is {
        VerificationKey(k) ->
          if k == vkh {
            acc + lovelace_of(o.value)
          } else {
            acc
          }
        _ -> acc
      }
    },
  )
}

fn holds_only_nft(value: Assets, policy: PolicyId, name: AssetName) -> Bool {
  without_lovelace(value) == from_asset(policy, name, 1)
}

fn valid_terms(
  d: SubDatum,
  fee_vkh: VerificationKeyHash,
  min_fee_bps: Int,
) -> Bool {
  and {
    d.amount >= min_amount,
    d.period >= min_period,
    d.fee_vkh == fee_vkh,
    d.fee_bps >= min_fee_bps,
    d.fee_bps <= max_fee_bps,
    d.merchant != d.fee_vkh,
  }
}

fn datum_of(o: Output) -> SubDatum {
  expect InlineDatum(raw) = o.datum
  expect d: SubDatum = raw
  d
}

validator recur(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  fee_vkh: VerificationKeyHash,
  min_fee_bps: Int,
) {
  mint(redeemer: MintAction, policy_id: PolicyId, tx: Transaction) {
    let minted = tx.mint |> tokens(policy_id) |> dict.to_pairs()
    when redeemer is {
      Subscribe { seed } -> {
        expect [Pair(name, qty)] = minted
        expect Some(_) = find_input(tx.inputs, seed)
        // The NFT goes to exactly one output, which must be our address.
        expect [out] =
          list.filter(
            tx.outputs,
            fn(o) { quantity_of(o.value, policy_id, name) != 0 },
          )
        let d = datum_of(out)
        let settings =
          protocol_settings.read(tx, settings_policy, settings_token_name)
        and {
          !settings.pause_protocol,
          qty == 1,
          name == token_name_for(seed),
          out.address.payment_credential == Script(policy_id),
          out.reference_script == None,
          holds_only_nft(out.value, policy_id, name),
          valid_terms(d, fee_vkh, min_fee_bps),
          lovelace_of(out.value) >= d.amount + min_reserve,
          list.has(tx.extra_signatories, d.subscriber),
        }
      }
      // Burning only. A state NFT can only be burned by spending its UTxO,
      // which the spend handler allows only on Cancel.
      Close -> list.all(minted, fn(Pair(_, q)) { q < 0 })
    }
  }

  spend(
    datum: Option<SubDatum>,
    redeemer: SpendAction,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(d) = datum
    expect Some(own) = find_input(tx.inputs, own_ref)
    let own_address = own.output.address
    expect Script(own_hash) = own_address.payment_credential
    // A UTxO is a subscription only if it carries exactly one of our NFTs.
    // Fakes sent to the address with a made-up datum fail here.
    expect [Pair(name, 1)] =
      own.output.value |> tokens(own_hash) |> dict.to_pairs()
    // One subscription per transaction: stops double satisfaction, where one
    // payment output would be counted for two subscriptions.
    expect
      list.count(
        tx.inputs,
        fn(i) { i.output.address.payment_credential == Script(own_hash) },
      ) == 1
    let in_lovelace = lovelace_of(own.output.value)
    when redeemer is {
      Collect -> {
        let settings =
          protocol_settings.read(tx, settings_policy, settings_token_name)
        expect Finite(now) = tx.validity_range.lower_bound.bound_type
        expect [cont] = list.filter(tx.outputs, fn(o) { o.address == own_address })
        let fee = fee_for(d.amount, d.fee_bps)
        and {
          !settings.pause_protocol,
          // Not before the due time; the new datum moves it one period on, so
          // a second collect in the same period fails.
          now >= d.next_collect,
          datum_of(cont) == SubDatum {
            ..d,
            next_collect: d.next_collect + d.period,
          },
          holds_only_nft(cont.value, own_hash, name),
          // At most `amount` leaves the script.
          lovelace_of(cont.value) >= in_lovelace - d.amount,
          paid_to(tx.outputs, d.merchant) >= d.amount - fee,
          paid_to(tx.outputs, d.fee_vkh) >= fee,
        }
      }
      TopUp -> {
        expect [cont] = list.filter(tx.outputs, fn(o) { o.address == own_address })
        and {
          datum_of(cont) == d,
          holds_only_nft(cont.value, own_hash, name),
          lovelace_of(cont.value) > in_lovelace,
        }
      }
      Cancel -> and {
          list.has(tx.extra_signatories, d.subscriber),
          quantity_of(tx.mint, own_hash, name) == -1,
        }
    }
  }

  else(_) {
    fail
  }
}

// --------------------------------- TESTS --------------------------------------
// Each test names the rule or attack it covers; SECURITY.md maps them.


const own_hash = #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const sub_key = #"5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b"

const merchant_key = #"3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e3e"

const fee_key = #"fefefefefefefefefefefefefefefefefefefefefefefefefefefefe"

const attacker = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const min_bps = 50

const month = 2_592_000_000

fn terms() -> SubDatum {
  SubDatum {
    subscriber: sub_key,
    merchant: merchant_key,
    amount: 10_000_000,
    period: month,
    next_collect: 1_000_000,
    fee_vkh: fee_key,
    fee_bps: 50,
  }
}

fn nft() -> AssetName {
  token_name_for(mock_output_reference(0))
}

fn state(lovelace: Int, d: SubDatum) -> Output {
  Output {
    address: from_script(own_hash),
    value: from_lovelace(lovelace) |> add(own_hash, nft(), 1),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

fn pay(key: ByteArray, lovelace: Int) -> Output {
  Output {
    address: from_verification_key(key),
    value: from_lovelace(lovelace),
    datum: NoDatum,
    reference_script: None,
  }
}

fn run_mint(r: MintAction, tx: Transaction) -> Bool {
  recur.mint(
    test_settings_policy,
    test_settings_token_name,
    fee_key,
    min_bps,
    r,
    own_hash,
    tx,
  )
}

fn run_spend(d: SubDatum, r: SpendAction, tx: Transaction) -> Bool {
  recur.spend(
    test_settings_policy,
    test_settings_token_name,
    fee_key,
    min_bps,
    Some(d),
    r,
    mock_output_reference(1),
    tx,
  )
}

// ---- Subscribe (mint) ----

fn subscribe_tx(out: Output) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [mock_input(mock_output_reference(0))],
    outputs: [out],
    mint: from_asset(own_hash, nft(), 1),
    extra_signatories: [sub_key],
  }
    |> with_settings(False)
}

fn subscribe(tx: Transaction) -> Bool {
  run_mint(Subscribe { seed: mock_output_reference(0) }, tx)
}

test subscribe_ok() {
  subscribe(subscribe_tx(state(15_000_000, terms())))
}

test subscribe_fails_when_paused() fail {
  subscribe(subscribe_tx(state(15_000_000, terms())) |> with_settings(True))
}

test subscribe_fails_fee_bps_too_low() fail {
  subscribe(subscribe_tx(state(15_000_000, SubDatum { ..terms(), fee_bps: 0 })))
}

test subscribe_fails_fee_bps_too_high() fail {
  subscribe(
    subscribe_tx(state(15_000_000, SubDatum { ..terms(), fee_bps: 5_000 })),
  )
}

test subscribe_fails_wrong_fee_address() fail {
  subscribe(
    subscribe_tx(state(15_000_000, SubDatum { ..terms(), fee_vkh: attacker })),
  )
}

test subscribe_fails_without_subscriber_signature() fail {
  subscribe(
    Transaction {
      ..subscribe_tx(state(15_000_000, terms())),
      extra_signatories: [attacker],
    },
  )
}

test subscribe_fails_without_seed_input() fail {
  subscribe(
    Transaction {
      ..subscribe_tx(state(15_000_000, terms())),
      inputs: [mock_input(mock_output_reference(5))],
    },
  )
}

test subscribe_fails_underfunded() fail {
  subscribe(subscribe_tx(state(11_000_000, terms())))
}

test subscribe_fails_amount_too_small() fail {
  subscribe(
    subscribe_tx(state(15_000_000, SubDatum { ..terms(), amount: 1_000_000 })),
  )
}

test subscribe_fails_period_too_short() fail {
  subscribe(subscribe_tx(state(15_000_000, SubDatum { ..terms(), period: 1 })))
}

test subscribe_fails_nft_sent_to_wallet() fail {
  let out =
    Output {
      ..pay(attacker, 15_000_000),
      value: from_lovelace(15_000_000) |> add(own_hash, nft(), 1),
      datum: InlineDatum(terms()),
    }
  subscribe(subscribe_tx(out))
}

test subscribe_fails_with_extra_tokens() fail {
  let s = state(15_000_000, terms())
  let out = Output { ..s, value: s.value |> add(attacker, "junk", 1) }
  subscribe(subscribe_tx(out))
}

test subscribe_fails_minting_two() fail {
  subscribe(
    Transaction {
      ..subscribe_tx(state(15_000_000, terms())),
      mint: from_asset(own_hash, nft(), 2),
    },
  )
}

test subscribe_fails_forged_token_name() fail {
  let s = state(15_000_000, terms())
  let out =
    Output {
      ..s,
      value: from_lovelace(15_000_000) |> add(own_hash, "forged", 1),
    }
  subscribe(
    Transaction {
      ..subscribe_tx(out),
      mint: from_asset(own_hash, "forged", 1),
    },
  )
}

test close_mint_allows_burn_only() {
  run_mint(
    Close,
    Transaction { ..placeholder, mint: from_asset(own_hash, nft(), -1) },
  )
}

test close_mint_cannot_mint() fail {
  run_mint(
    Close,
    Transaction { ..placeholder, mint: from_asset(own_hash, nft(), 1) },
  )
}

// ---- Collect (spend) ----

fn own_input(lovelace: Int, d: SubDatum) -> Input {
  Input { output_reference: mock_output_reference(1), output: state(lovelace, d) }
}

fn next(d: SubDatum) -> SubDatum {
  SubDatum { ..d, next_collect: d.next_collect + d.period }
}

fn collect_tx(outputs: List<Output>, now: Int) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [own_input(15_000_000, terms())],
    outputs: outputs,
    validity_range: interval.after(now),
  }
    |> with_settings(False)
}

fn good_collect_outputs() -> List<Output> {
  [
    state(5_000_000, next(terms())),
    pay(merchant_key, 9_000_000),
    pay(fee_key, 1_000_000),
  ]
}

test collect_ok() {
  run_spend(terms(), Collect, collect_tx(good_collect_outputs(), 2_000_000))
}

test collect_is_permissionless_keeper_can_trigger() {
  // No signature needed: the money can only go to the merchant and fee address.
  run_spend(
    terms(),
    Collect,
    Transaction {
      ..collect_tx(good_collect_outputs(), 2_000_000),
      extra_signatories: [attacker],
    },
  )
}

test collect_fails_early() fail {
  run_spend(terms(), Collect, collect_tx(good_collect_outputs(), 999_999))
}

test collect_fails_without_lower_bound() fail {
  run_spend(
    terms(),
    Collect,
    Transaction {
      ..collect_tx(good_collect_outputs(), 2_000_000),
      validity_range: interval.everything,
    },
  )
}

test collect_fails_double_collect_same_period() fail {
  // Second collect on the advanced state, still inside the same period.
  let d = next(terms())
  let tx =
    Transaction {
      ..collect_tx(
        [state(1_000_000, next(d)), pay(merchant_key, 9_000_000), pay(fee_key, 1_000_000)],
        2_000_000,
      ),
      inputs: [own_input(5_000_000, d)],
    }
  run_spend(d, Collect, tx)
}

test collect_fails_without_advancing_next_collect() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [state(5_000_000, terms()), pay(merchant_key, 9_000_000), pay(fee_key, 1_000_000)],
      2_000_000,
    ),
  )
}

test collect_fails_over_collect() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [state(4_000_000, next(terms())), pay(merchant_key, 10_000_000), pay(fee_key, 1_000_000)],
      2_000_000,
    ),
  )
}

test collect_fails_wrong_merchant() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [state(5_000_000, next(terms())), pay(attacker, 9_000_000), pay(fee_key, 1_000_000)],
      2_000_000,
    ),
  )
}

test collect_fails_datum_tampering_merchant() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [
        state(5_000_000, SubDatum { ..next(terms()), merchant: attacker }),
        pay(merchant_key, 9_000_000),
        pay(fee_key, 1_000_000),
      ],
      2_000_000,
    ),
  )
}

test collect_fails_datum_tampering_amount() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [
        state(5_000_000, SubDatum { ..next(terms()), amount: 50_000_000 }),
        pay(merchant_key, 9_000_000),
        pay(fee_key, 1_000_000),
      ],
      2_000_000,
    ),
  )
}

test collect_fails_value_stealing_second_subscription() fail {
  // Two subscriptions in one tx, one merchant payout: double satisfaction.
  let other =
    Input {
      output_reference: mock_output_reference(2),
      output: state(15_000_000, terms()),
    }
  let tx = collect_tx(good_collect_outputs(), 2_000_000)
  run_spend(terms(), Collect, Transaction { ..tx, inputs: [own_input(15_000_000, terms()), other] })
}

test collect_fails_value_stealing_redirected_stake() fail {
  // Continuing output to our script but with the attacker's stake key.
  let s = state(5_000_000, next(terms()))
  let moved =
    Output {
      ..s,
      address: Address {
        payment_credential: Script(own_hash),
        stake_credential: Some(Inline(VerificationKey(attacker))),
      },
    }
  run_spend(
    terms(),
    Collect,
    collect_tx([moved, pay(merchant_key, 9_000_000), pay(fee_key, 1_000_000)], 2_000_000),
  )
}

test collect_fails_value_stealing_extra_token_out() fail {
  // NFT walks out of the state UTxO.
  let s = state(5_000_000, next(terms()))
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [
        Output { ..s, value: from_lovelace(5_000_000) },
        pay(merchant_key, 9_000_000),
        pay(fee_key, 1_000_000),
      ],
      2_000_000,
    ),
  )
}

test collect_fails_fee_absent() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx([state(5_000_000, next(terms())), pay(merchant_key, 10_000_000)], 2_000_000),
  )
}

test collect_fails_fee_too_low() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(
      [state(5_000_000, next(terms())), pay(merchant_key, 9_500_000), pay(fee_key, 500_000)],
      2_000_000,
    ),
  )
}

test collect_fails_when_paused() fail {
  run_spend(
    terms(),
    Collect,
    collect_tx(good_collect_outputs(), 2_000_000) |> with_settings(True),
  )
}

test spoofed_utxo_without_nft_is_rejected() fail {
  // Someone sends ADA to the script with a made-up datum but no NFT.
  let fake =
    Input {
      output_reference: mock_output_reference(1),
      output: Output { ..state(15_000_000, terms()), value: from_lovelace(15_000_000) },
    }
  run_spend(
    terms(),
    Collect,
    Transaction { ..collect_tx(good_collect_outputs(), 2_000_000), inputs: [fake] },
  )
}

// ---- Cancel ----

fn cancel_tx(signer: ByteArray, burn: Int) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [own_input(15_000_000, terms())],
    outputs: [pay(sub_key, 15_000_000)],
    mint: if burn == 0 {
      assets.zero
    } else {
      from_asset(own_hash, nft(), burn)
    },
    extra_signatories: [signer],
  }
}

test cancel_ok_any_time_even_paused() {
  run_spend(terms(), Cancel, cancel_tx(sub_key, -1) |> with_settings(True))
}

test cancel_fails_by_non_subscriber() fail {
  run_spend(terms(), Cancel, cancel_tx(attacker, -1))
}

test cancel_fails_by_merchant() fail {
  run_spend(terms(), Cancel, cancel_tx(merchant_key, -1))
}

test cancel_fails_without_burning_nft() fail {
  run_spend(terms(), Cancel, cancel_tx(sub_key, 0))
}

// ---- TopUp ----

fn topup_tx(out: Output) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [own_input(15_000_000, terms())],
    outputs: [out],
  }
}

test topup_ok() {
  run_spend(terms(), TopUp, topup_tx(state(40_000_000, terms())))
}

test topup_fails_changing_datum() fail {
  run_spend(
    terms(),
    TopUp,
    topup_tx(state(40_000_000, SubDatum { ..terms(), amount: 40_000_000 })),
  )
}

test topup_fails_without_adding_value() fail {
  run_spend(terms(), TopUp, topup_tx(state(14_000_000, terms())))
}

// ---- Fee schedule ----

test fee_is_clamped() {
  and {
    fee_for(10_000_000, 50) == 1_000_000,
    fee_for(1_000_000_000, 50) == 5_000_000,
    fee_for(100_000_000_000, 50) == 25_000_000,
  }
}

test token_name_vector() {
  // Same vector as off-chain/src/contract.test.ts.
  token_name_for(
    OutputReference {
      transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
      output_index: 0,
    },
  ) == #"489cfecfec6eb8710b4fde13ef6344e814ad4a2c0d65af7b90c6e165"
}
