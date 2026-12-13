import { deserializeAddress } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  decodeTerms,
  enterpriseAddress,
  feeFor,
  hasBundledBlueprint,
  recurScript,
  type RecurParams,
  type Terms,
  termsToData,
  tokenNameFor,
} from "./contract.js";
import { settingsRefFor } from "./settings.js";

const ZERO = "00".repeat(32);

function params(minFeeBps = 50): RecurParams {
  return {
    settings: settingsRefFor(
      { seedUtxo: { txHash: ZERO, outputIndex: 0 }, authKeyHash: "00".repeat(28), applyDelay: 0 },
      0,
    ),
    feeKeyHash: "fe".repeat(28),
    minFeeBps,
  };
}

describe("fee schedule (matches recur.ak fee_for)", () => {
  it("clamps to [1 ADA, 25 ADA]", () => {
    expect(feeFor(10_000_000n, 50)).toBe(1_000_000n);
    expect(feeFor(1_000_000_000n, 50)).toBe(5_000_000n);
    expect(feeFor(100_000_000_000n, 50)).toBe(25_000_000n);
  });
});

describe("subscription NFT name (matches recur.ak token_name_for)", () => {
  it("is blake2b_224 of index byte ++ tx id", () => {
    // Same vector as the on-chain test `token_name_vector`.
    expect(tokenNameFor({ txHash: ZERO, outputIndex: 0 })).toBe(
      "489cfecfec6eb8710b4fde13ef6344e814ad4a2c0d65af7b90c6e165",
    );
  });
  it("differs per output index", () => {
    expect(tokenNameFor({ txHash: ZERO, outputIndex: 1 })).not.toBe(
      tokenNameFor({ txHash: ZERO, outputIndex: 0 }),
    );
  });
});

describe("datum round trip", () => {
  it("encodes and decodes the terms", async () => {
    const t: Terms = {
      subscriber: "5b".repeat(28),
      merchant: "3e".repeat(28),
      amount: 10_000_000n,
      period: 2_592_000_000,
      nextCollect: 1_700_000_000_000,
      feeKeyHash: "fe".repeat(28),
      feeBps: 50,
    };
    const { serializeData } = await import("@meshsdk/core");
    const cbor = serializeData(termsToData(t));
    expect(decodeTerms(cbor)).toEqual(t);
  });
});

describe("enterprise address", () => {
  it("round-trips the key hash on testnet", () => {
    const kh = "3e".repeat(28);
    const addr = enterpriseAddress(kh, 0);
    expect(addr.startsWith("addr_test1v")).toBe(true);
    expect(deserializeAddress(addr).pubKeyHash).toBe(kh);
  });
});

(hasBundledBlueprint() ? describe : describe.skip)("script derivation", () => {
  it("is deterministic and bound to its parameters", () => {
    const a = recurScript(params());
    expect(recurScript(params()).policyId).toBe(a.policyId);
    expect(a.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(recurScript(params(100)).policyId).not.toBe(a.policyId);
  });
});
