import { EXPLORER } from "../lib/chain";

export function TxStatus({ busy, txHash, error }: { busy: string | null; txHash: string | null; error: string | null }) {
  if (busy) return <div className="notice">{busy}… confirm in your wallet.</div>;
  if (error) return <div className="notice err">{error}</div>;
  if (txHash) return <div className="notice">Submitted. <a className="acid" href={`${EXPLORER}/tx/${txHash}`} target="_blank" rel="noreferrer">View transaction</a>. It confirms in about 20 seconds.</div>;
  return null;
}
