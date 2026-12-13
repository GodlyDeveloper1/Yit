import { useState } from "react";
import { launchSettings } from "recur-off-chain";

import { TxStatus } from "../components/TxStatus";
import { WalletButton } from "../components/Layout";
import { DEPLOYMENT, NETWORK, provider, recurParams } from "../lib/chain";
import { useTx } from "../lib/useTx";
import { useWallet } from "../lib/wallet";

/** One-time deploy: launch the contracts-library Settings from a browser wallet. */
export default function Admin() {
  const { api, keyHash, address } = useWallet();
  const tx = useTx();
  const [out, setOut] = useState<string | null>(null);
  const params = recurParams();
  return (
    <div className="wrap" style={{ paddingBottom: 120 }}>
      <div className="page-head">
        <span className="kicker">Deploy</span>
        <h1>Launch Recur.</h1>
        <p className="muted">Launches the contracts-library Settings instance (the protocol's pause switch), signed in your browser wallet. Your wallet's key becomes the Settings admin and the fee address.</p>
      </div>
      {params ? <div className="notice">Already deployed. Settings seed <code>{DEPLOYMENT.settings!.seedUtxo.txHash}#{DEPLOYMENT.settings!.seedUtxo.outputIndex}</code></div> : !api ? <WalletButton /> : (
        <div className="card form" style={{ maxWidth: 640 }}>
          <button className="btn primary" disabled={!!tx.busy} onClick={() => tx.run("Launching Settings", async () => {
            const r = await launchSettings({ provider: provider(), wallet: api, network: NETWORK, applyDelay: 0 });
            setOut(JSON.stringify({ network: "preprod", settings: r.deployment, feeKeyHash: keyHash, feeAddress: address, minFeeBps: 50 }, null, 2));
            return r.built;
          })}>Launch Settings on preprod</button>
          <TxStatus {...tx} />
          {out && tx.txHash && <><p>Save this as <code>frontend/src/deployment.json</code>:</p><pre className="code">{out}</pre></>}
        </div>
      )}
    </div>
  );
}
