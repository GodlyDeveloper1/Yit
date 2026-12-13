// Recur off-chain core: derive the script, and build every protocol
// transaction (subscribe, collect, top up, cancel) with a MeshJS TxBuilder.
//
// Framework-agnostic: the same class runs in Node (MeshWallet, tests, the
// keeper CLI) and in the browser (a CIP-30 wallet in the web app). It never
// touches keys; the TxWallet passed in signs.
import {
  applyParamsToScript,
  type BuiltTx,
  deserializeAddress,
  deserializeDatum,
  guard,
  type IFetcher,
  type ISubmitter,
  mConStr0,
  mConStr1,
  mConStr2,
  mint,
  type NetworkInput,
  output,
  referenceInput,
  resolveScriptHash,
  spend,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";
import { blake2b } from "@noble/hashes/blake2b";

import { bundledBlueprint } from "./blueprint.generated.js";

export const LANGUAGE_VERSION = "V3" as const;

/** Protocol constants. Must match on-chain/validators/recur.ak. */
export const MIN_AMOUNT = 2_000_000n;
export const MIN_RESERVE = 2_000_000n;
export const MIN_PERIOD_MS = 60_000;
export const MIN_FEE = 1_000_000n;
export const MAX_FEE = 25_000_000n;
export const MAX_FEE_BPS = 1_000;

export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

export type SettingsRef = { policyId: string; tokenName: string; address: string };

/** Deployment-wide parameters baked into the script. */
export type RecurParams = {
  settings: SettingsRef;
  /** Payment key hash that receives protocol fees. */
  feeKeyHash: string;
  /** Lowest fee rate a subscription may carry, in basis points. */
  minFeeBps: number;
  /** Optional full fee address (same payment key) so fees land where wallets show them. */
  feeAddress?: string;
};

/** A subscription's terms (the inline datum). Amounts in lovelace, times in POSIX ms. */
export type Terms = {
  subscriber: string;
  merchant: string;
  amount: bigint;
  period: number;
  nextCollect: number;
  feeKeyHash: string;
  feeBps: number;
};

/** A subscription read from chain. */
export type Subscription = {
  id: string;
  utxo: UTxO;
  terms: Terms;
  lovelace: bigint;
};

export function findValidator(blueprint: Blueprint, suffix: string): string {
  const v = blueprint.validators.find((x) => x.title === suffix || x.title.endsWith(`.${suffix}`));
  if (!v) {
    const known = blueprint.validators.map((x) => x.title).join(", ");
    throw new Error(`Validator "${suffix}" not found in blueprint. Available: ${known}`);
  }
  return v.compiledCode;
}

export { bundledBlueprint };

export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

export function recurCompiledCode(): string {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint bundled. Run `just build` at the project root (on-chain first).",
    );
  }
  return findValidator(bundledBlueprint, "recur.spend");
}

/** fee = amount * bps / 10000, clamped to [1 ADA, 25 ADA]. */
export function feeFor(amount: bigint, bps: number): bigint {
  const f = (amount * BigInt(bps)) / 10_000n;
  return f < MIN_FEE ? MIN_FEE : f > MAX_FEE ? MAX_FEE : f;
}

const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((b) => parseInt(b, 16)));
const bytesToHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Subscription NFT name: blake2b_224(output_index byte ++ tx_id). */
export function tokenNameFor(seed: { txHash: string; outputIndex: number }): string {
  if (seed.outputIndex > 255) throw new Error("seed output index must be < 256");
  const bytes = new Uint8Array(33);
  bytes[0] = seed.outputIndex;
  bytes.set(hexToBytes(seed.txHash), 1);
  return bytesToHex(blake2b(bytes, { dkLen: 28 }));
}

export function termsToData(t: Terms) {
  return mConStr0([
    t.subscriber,
    t.merchant,
    t.amount,
    t.period,
    t.nextCollect,
    t.feeKeyHash,
    t.feeBps,
  ]);
}

type J = { constructor?: number; fields?: J[]; bytes?: string; int?: number | bigint };

export function decodeTerms(datumCbor: string): Terms {
  const j = deserializeDatum<J>(datumCbor);
  const f = j.fields ?? [];
  if (Number(j.constructor) !== 0 || f.length !== 7) throw new Error("not a Recur datum");
  return {
    subscriber: f[0].bytes!,
    merchant: f[1].bytes!,
    amount: BigInt(f[2].int!),
    period: Number(f[3].int),
    nextCollect: Number(f[4].int),
    feeKeyHash: f[5].bytes!,
    feeBps: Number(f[6].int),
  };
}

/** The payment key hash behind an address. */
export function keyHashOf(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error("address has no payment key");
  return pubKeyHash;
}

export type RecurProvider = IFetcher & ISubmitter;

export async function findSettingsUtxo(
  fetcher: IFetcher,
  settings: SettingsRef,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(settings.address, settings.policyId + settings.tokenName);
  return utxos.find((u) => u.output.plutusData !== undefined);
}

/** Pure script derivation, usable without a wallet or network. */
export function recurScript(params: RecurParams, networkId: 0 | 1 = 0) {
  const code = applyParamsToScript(recurCompiledCode(), [
    params.settings.policyId,
    params.settings.tokenName,
    params.feeKeyHash,
    params.minFeeBps,
  ]);
  const policyId = resolveScriptHash(code, LANGUAGE_VERSION);
  return { code, policyId, networkId };
}

export type RecurContractInput = {
  provider: RecurProvider;
  network: NetworkInput;
  wallet: TxWallet;
  params: RecurParams;
};

export class RecurContract {
  readonly params: RecurParams;
  readonly code: string;
  readonly policyId: string;
  readonly address: string;
  private readonly provider: RecurProvider;
  private readonly wallet: TxWallet;
  private readonly builder: TxBuilder;

  constructor(input: RecurContractInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.params = input.params;
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    const { code, policyId } = recurScript(input.params);
    this.code = code;
    this.policyId = policyId;
    this.address = this.builder.scriptAddress({ code, version: LANGUAGE_VERSION });
  }

  private get script() {
    return { code: this.code, version: LANGUAGE_VERSION };
  }

  private async settingsUtxo(): Promise<UTxO> {
    const u = await findSettingsUtxo(this.provider, this.params.settings);
    if (!u) throw new Error(`Settings UTxO not found at ${this.params.settings.address}`);
    return u;
  }

  /** Every live subscription at the script address (NFT-verified). */
  async list(): Promise<Subscription[]> {
    const utxos = await this.provider.fetchAddressUTxOs(this.address);
    const subs: Subscription[] = [];
    for (const utxo of utxos) {
      const nft = utxo.output.amount.find((a) => a.unit.startsWith(this.policyId) && a.quantity === "1");
      if (!nft || !utxo.output.plutusData) continue;
      try {
        subs.push({
          id: nft.unit.slice(56),
          utxo,
          terms: decodeTerms(utxo.output.plutusData),
          lovelace: BigInt(utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0"),
        });
      } catch {
        // not a Recur datum: ignore
      }
    }
    return subs;
  }

  async get(id: string): Promise<Subscription | undefined> {
    return (await this.list()).find((s) => s.id === id);
  }

  /**
   * Subscribe: lock `deposit` lovelace (at least amount + 2 ADA) with the
   * terms, mint the subscription NFT. Signed by the subscriber (the wallet).
   */
  async subscribe(input: {
    merchant: string;
    amount: bigint;
    period: number;
    firstCollect: number;
    deposit: bigint;
    feeBps?: number;
  }): Promise<{ built: BuiltTx; id: string; terms: Terms }> {
    const { utxos, changeAddress } = await this.builder.readPayer(this.wallet);
    const seed = utxos.find((u) => u.outputIndex < 256);
    if (!seed) throw new Error("No usable UTxO in wallet");
    const id = tokenNameFor({ txHash: seed.txHash, outputIndex: seed.outputIndex });
    const subscriber = keyHashOf(changeAddress);
    const terms: Terms = {
      subscriber,
      merchant: input.merchant,
      amount: input.amount,
      period: input.period,
      nextCollect: input.firstCollect,
      feeKeyHash: this.params.feeKeyHash,
      feeBps: input.feeBps ?? this.params.minFeeBps,
    };
    if (input.deposit < input.amount + MIN_RESERVE) {
      throw new Error("Deposit must cover one period plus 2 ADA");
    }
    const built = await this.builder.build(
      [
        spend.pubKey({ utxo: seed, label: "seed" }),
        mint.plutus({
          script: this.script,
          redeemer: { data: mConStr0([mConStr0([seed.txHash, seed.outputIndex])]) },
          assets: { [id]: 1n },
        }),
        output({
          address: this.address,
          value: { lovelace: input.deposit, [this.policyId + id]: 1n },
          datum: { type: "inline", data: termsToData(terms) },
          label: "subscription",
        }),
        referenceInput({ utxo: await this.settingsUtxo(), label: "settings" }),
        guard.pubKey({ keyHash: subscriber }),
      ],
      { payer: this.wallet },
    );
    return { built, id, terms };
  }

  /**
   * Collect one period. Anyone may submit it (merchant, keeper, agent): the
   * payout can only go to the merchant and the fee address.
   */
  async collect(sub: Subscription, now: number, merchantAddress?: string): Promise<BuiltTx> {
    const t = sub.terms;
    if (now < t.nextCollect) throw new Error("Not due yet");
    const fee = feeFor(t.amount, t.feeBps);
    const remainder = sub.lovelace - t.amount;
    if (remainder < MIN_RESERVE) throw new Error("Balance too low for another period: top up or cancel");
    // Pay full wallet addresses when we know them (the validator checks the
    // payment key only); otherwise the key's enterprise address.
    let merchantAddr = merchantAddress;
    if (!merchantAddr) {
      const { changeAddress } = await this.builder.readPayer(this.wallet);
      merchantAddr = keyHashOf(changeAddress) === t.merchant ? changeAddress : this.keyAddress(t.merchant);
    }
    if (keyHashOf(merchantAddr) !== t.merchant) throw new Error("merchantAddress doesn't match the merchant key");
    const feeAddr =
      this.params.feeAddress && keyHashOf(this.params.feeAddress) === t.feeKeyHash
        ? this.params.feeAddress
        : this.keyAddress(t.feeKeyHash);
    return this.builder.build(
      [
        spend.plutus({
          utxo: sub.utxo,
          script: this.script,
          redeemer: { data: mConStr0([]) },
          label: "subscription",
        }),
        output({
          address: this.address,
          value: { lovelace: remainder, [this.policyId + sub.id]: 1n },
          datum: { type: "inline", data: termsToData({ ...t, nextCollect: t.nextCollect + t.period }) },
          label: "continuing",
        }),
        output({ address: merchantAddr, value: { lovelace: t.amount - fee }, label: "merchant" }),
        output({ address: feeAddr, value: { lovelace: fee }, label: "fee" }),
        referenceInput({ utxo: await this.settingsUtxo(), label: "settings" }),
        validity({ from: Math.max(t.nextCollect, now - 60_000) }),
      ],
      { payer: this.wallet },
    );
  }

  /** Add lovelace to a subscription; terms unchanged. */
  async topUp(sub: Subscription, add: bigint): Promise<BuiltTx> {
    return this.builder.build(
      [
        spend.plutus({ utxo: sub.utxo, script: this.script, redeemer: { data: mConStr1([]) }, label: "subscription" }),
        output({
          address: this.address,
          value: { lovelace: sub.lovelace + add, [this.policyId + sub.id]: 1n },
          datum: { type: "inline", data: termsToData(sub.terms) },
          label: "continuing",
        }),
      ],
      { payer: this.wallet },
    );
  }

  /** Cancel: subscriber takes the remainder back, NFT is burned. */
  async cancel(sub: Subscription): Promise<BuiltTx> {
    return this.builder.build(
      [
        spend.plutus({ utxo: sub.utxo, script: this.script, redeemer: { data: mConStr2([]) }, label: "subscription" }),
        mint.plutus({ script: this.script, redeemer: { data: mConStr1([]) }, assets: { [sub.id]: -1n } }),
        guard.pubKey({ keyHash: sub.terms.subscriber }),
      ],
      { payer: this.wallet },
    );
  }

  /** An enterprise address for a payment key hash on this network. */
  keyAddress(keyHash: string): string {
    return enterpriseAddress(keyHash, this.address.startsWith("addr_test") ? 0 : 1);
  }
}

// ---- bech32 enterprise address (no stake part) for a payment key hash ----
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values: number[]): number {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= G[i];
  }
  return chk;
}
function toWords(bytes: Uint8Array): number[] {
  let acc = 0, bits = 0;
  const out: number[] = [];
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out.push((acc >> bits) & 31);
    }
  }
  if (bits > 0) out.push((acc << (5 - bits)) & 31);
  return out;
}
export function enterpriseAddress(keyHash: string, networkId: 0 | 1): string {
  const hrp = networkId === 0 ? "addr_test" : "addr";
  const data = toWords(Uint8Array.from([0x60 | networkId, ...hexToBytes(keyHash)]));
  const hrpx = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat(0, [...hrp].map((c) => c.charCodeAt(0) & 31));
  const mod = polymod([...hrpx, ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...checksum].map((d) => CHARSET[d]).join("");
}
