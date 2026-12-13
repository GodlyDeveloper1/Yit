// End-to-end on a local Yaci devnet: launch the contracts-library Settings,
// subscribe, collect, reject a double collect and attacker actions, top up,
// pause, then cancel. Runs from `just test` (devnet/scripts/devnet-test.sh
// brings the devnet up and sets INDEXER_URL); self-skips without a devnet.
// Wallets are throwaway, generated in memory for the test only.
import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, MeshWallet, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint, keyHashOf, RecurContract, type RecurParams } from "./contract.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const requireDevnet = (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("Recur on a Yaci devnet", () => {
    it("needs a bundled blueprint", () => {
      throw new Error("Devnet is live but no bundled blueprint: build on-chain first.");
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 60): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(1000);
  }
  throw new Error("timed out waiting for the devnet");
}

async function lovelaceAt(provider: YaciProvider, address: string): Promise<bigint> {
  const utxos = await provider.fetchAddressUTxOs(address);
  return utxos.reduce(
    (s, u) => s + BigInt(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0"),
    0n,
  );
}

(canRun ? describe : describe.skip)("Recur on a Yaci devnet", () => {
  it("runs the full subscription lifecycle and rejects attacks", { timeout: 600_000 }, async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);

    const mkWallet = async (fund: string[]) => {
      const brewed = MeshWallet.brew();
      const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
      const w = new MeshWallet({
        networkId: 0,
        fetcher: provider,
        submitter: provider,
        key: { type: "mnemonic", words },
      });
      await w.init();
      const address = await w.getChangeAddress();
      for (const ada of fund) await provider.addressTopup(address, ada);
      await poll(() => provider.fetchAddressUTxOs(address), (u) => u.length >= fund.length);
      return { w, address, words };
    };

    const subscriber = await mkWallet(["10", "1000"]);
    const merchant = await mkWallet(["10", "100"]);
    const feeWallet = await mkWallet(["10"]);
    const attacker = await mkWallet(["10", "100"]);

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: subscriber.words,
      },
      provider,
    );

    // contracts-library Settings: the protocol's pause switch.
    const launch = await launchSettings({ provider, wallet: subscriber.w, network, applyDelay: 0 });
    await waitForTx(provider, await send(launch.built));
    const settings = new ProtocolSettings({
      provider,
      wallet: subscriber.w,
      network,
      deployment: launch.deployment,
    });
    expect(await settings.read()).toEqual({ paused: false, pending: null });

    const params: RecurParams = {
      settings: settings.ref,
      feeKeyHash: keyHashOf(feeWallet.address),
      minFeeBps: 50,
      feeAddress: feeWallet.address,
    };
    const asSubscriber = new RecurContract({ provider, network, wallet: subscriber.w, params });
    const asMerchant = new RecurContract({ provider, network, wallet: merchant.w, params });
    const asAttacker = new RecurContract({ provider, network, wallet: attacker.w, params });

    // Subscribe: 5 ADA per minute, first collection due now, 20 ADA deposited.
    const now0 = await chainTime(provider);
    const sub = await asSubscriber.subscribe({
      merchant: keyHashOf(merchant.address),
      amount: 5_000_000n,
      period: 60_000,
      firstCollect: now0,
      deposit: 20_000_000n,
    });
    await waitForTx(provider, await send(sub.built), asSubscriber.address);
    let s = await poll(() => asSubscriber.get(sub.id), (x) => x !== undefined);
    expect(s!.lovelace).toBe(20_000_000n);
    expect(s!.terms.subscriber).toBe(keyHashOf(subscriber.address));

    // Collect once: merchant gets 4 ADA, fee address 1 ADA, 15 ADA stays.
    const merchantBefore = await lovelaceAt(provider, merchant.address);
    const feeBefore = await lovelaceAt(provider, feeWallet.address);
    const c1 = await asMerchant.collect(s!, await chainTime(provider));
    await waitForTx(provider, await send(c1), asSubscriber.address);
    s = await poll(() => asSubscriber.get(sub.id), (x) => x !== undefined && x.lovelace === 15_000_000n);
    expect(s!.terms.nextCollect).toBe(now0 + 60_000);
    await poll(() => lovelaceAt(provider, feeWallet.address), (v) => v === feeBefore + 1_000_000n);
    // The merchant paid the tx fee from its own funds and received 4 ADA.
    await poll(() => lovelaceAt(provider, merchant.address), (v) => v > merchantBefore + 3_000_000n);

    // Double collect in the same period: rejected by the validator.
    await expect(asMerchant.collect({ ...s!, terms: { ...s!.terms, nextCollect: now0 } }, await chainTime(provider)))
      .rejects.toThrow();

    // Attacker cannot cancel someone else's subscription: the tx needs the
    // subscriber's signature, so signing + submitting it fails.
    await expect((async () => send(await asAttacker.cancel(s!)))()).rejects.toThrow();

    // Anyone can top up; terms are unchanged.
    const t = await asSubscriber.topUp(s!, 10_000_000n);
    await waitForTx(provider, await send(t), asSubscriber.address);
    s = await poll(() => asSubscriber.get(sub.id), (x) => x !== undefined && x.lovelace === 25_000_000n);

    // Pause via contracts-library Settings: collections stop...
    const p = await settings.proposePaused(true);
    await waitForTx(provider, await send(p.built));
    await waitUntil(provider, p.applyAfter);
    await waitForTx(provider, await send(await settings.apply()));
    expect((await settings.read()).paused).toBe(true);
    await waitUntil(provider, s!.terms.nextCollect);
    await expect(asMerchant.collect(s!, await chainTime(provider))).rejects.toThrow();

    // ...but the subscriber can still cancel and take everything back.
    const before = await lovelaceAt(provider, subscriber.address);
    const c = await asSubscriber.cancel(s!);
    await waitForTx(provider, await send(c));
    await poll(() => asSubscriber.get(sub.id), (x) => x === undefined);
    await poll(() => lovelaceAt(provider, subscriber.address), (v) => v > before + 24_000_000n);
  });
});
