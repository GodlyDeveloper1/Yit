import { type Cip30WalletApi, TxBuilder } from "@meshsdk/core";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { X } from "lucide-react";

import { keyHashOf } from "recur-off-chain";
import { NETWORK, provider } from "./chain";

type WalletInfo = { id: string; name: string; install: string };
export const WALLETS: WalletInfo[] = [
  { id: "eternl", name: "Eternl", install: "https://eternl.io" },
  { id: "lace", name: "Lace", install: "https://www.lace.io" },
  { id: "nami", name: "Nami", install: "https://namiwallet.io" },
  { id: "typhoncip30", name: "Typhon", install: "https://typhonwallet.io" },
];

type Cardano = Record<string, { name?: string; icon?: string; enable: () => Promise<Cip30WalletApi> }>;
const injected = (): Cardano => ((window as unknown as { cardano?: Cardano }).cardano ?? {});

type Ctx = {
  api: Cip30WalletApi | null;
  walletName: string | null;
  address: string | null;
  keyHash: string | null;
  open: () => void;
  disconnect: () => void;
  refresh: () => Promise<void>;
};
const WalletCtx = createContext<Ctx>(null as never);
export const useWallet = () => useContext(WalletCtx);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [api, setApi] = useState<Cip30WalletApi | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const readAddress = useCallback(async (a: Cip30WalletApi) => {
    const b = new TxBuilder({ network: NETWORK, provider: provider() });
    const { changeAddress } = await b.readPayer(a);
    setAddress(changeAddress);
  }, []);

  const connect = async (w: WalletInfo) => {
    setErr(null);
    const ext = injected()[w.id];
    if (!ext) return window.open(w.install, "_blank");
    try {
      const a = await ext.enable();
      const net = await a.getNetworkId();
      if (net !== 0) throw new Error("Switch your wallet to the Preprod testnet.");
      setApi(a);
      setWalletName(w.name);
      await readAddress(a);
      localStorage.setItem("recur.wallet", w.id);
      setPicker(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    let id: string | null = null;
    try { id = localStorage.getItem("recur.wallet"); } catch { /* storage unavailable */ }
    const w = WALLETS.find((x) => x.id === id);
    if (w && injected()[w.id]) void connect(w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const disconnect = () => {
    setApi(null); setAddress(null); setWalletName(null);
    try { localStorage.removeItem("recur.wallet"); } catch { /* ignore */ }
  };

  const keyHash = address ? safeKeyHash(address) : null;

  return (
    <WalletCtx.Provider value={{ api, walletName, address, keyHash, open: () => setPicker(true), disconnect, refresh: async () => { if (api) await readAddress(api); } }}>
      {children}
      {picker && (
        <div className="scrim" onClick={() => setPicker(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <strong style={{ fontSize: 22, letterSpacing: "-.02em" }}>Connect a wallet</strong>
              <button className="btn ghost" style={{ marginLeft: "auto", padding: 8 }} onClick={() => setPicker(false)} aria-label="Close"><X /></button>
            </div>
            <p className="muted" style={{ margin: "6px 0 8px", fontSize: 14 }}>Recur runs on Cardano Preprod. Your keys never leave your wallet.</p>
            {WALLETS.map((w) => {
              const ext = injected()[w.id];
              return (
                <button key={w.id} className="wallet-row" onClick={() => connect(w)}>
                  {ext?.icon ? <img src={ext.icon} alt="" /> : <span className="wallet-glyph">{w.name[0]}</span>}
                  {w.name}
                  <span className="tag">{ext ? "Detected" : "Install"}</span>
                </button>
              );
            })}
            {err && <div className="notice err" style={{ marginTop: 14 }}>{err}</div>}
          </div>
        </div>
      )}
    </WalletCtx.Provider>
  );
}

function safeKeyHash(address: string): string | null {
  try { return keyHashOf(address); } catch { return null; }
}
