import type { BuiltTx } from "@meshsdk/core";
import { useState } from "react";

import { friendlyError } from "./chain";

/** Sign with the connected wallet, submit, and track status. */
export function useTx() {
  const [busy, setBusy] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (label: string, build: () => Promise<BuiltTx>, after?: () => void) => {
    setBusy(label); setError(null); setTxHash(null);
    try {
      const built = await build();
      await built.sign();
      await built.submit();
      setTxHash(built.txHash);
      after?.();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };
  return { busy, txHash, error, run };
}
