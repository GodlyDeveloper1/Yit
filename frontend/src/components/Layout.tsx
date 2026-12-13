import { type ReactNode, useEffect } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { LogOut, Wallet } from "lucide-react";

import { short } from "../lib/chain";
import { useWallet } from "../lib/wallet";

export function WalletButton() {
  const { address, walletName, open, disconnect } = useWallet();
  if (!address) return <button className="btn primary" onClick={open}><Wallet /> Connect wallet</button>;
  return (
    <button className="btn" onClick={disconnect} title="Disconnect">
      <span className="mono" style={{ fontSize: 13 }}>{walletName} · {short(address, 6)}</span><LogOut />
    </button>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <>
      <nav className="nav">
        <div className="wrap">
          <Link to="/" className="brand"><img src="/logo.svg" alt="" />Recur</Link>
          <div className="nav-links">
            <NavLink to="/merchants">Merchants</NavLink>
            <NavLink to="/subscribers">Subscribers</NavLink>
            <NavLink to="/agents">AI agents</NavLink>
            <NavLink to="/pricing">Pricing</NavLink>
            <NavLink to="/proof">Live proof</NavLink>
            <NavLink to="/docs">Docs</NavLink>
          </div>
          <div className="spacer" />
          <NavLink to="/app" className="btn ghost" style={{ padding: "10px 16px" }}>Open app</NavLink>
          <WalletButton />
        </div>
      </nav>
      <main>{children}</main>
      <Footer />
    </>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="cols">
          <div>
            <Link to="/" className="brand"><img src="/logo.svg" alt="" />Recur</Link>
            <p className="muted" style={{ maxWidth: 320, fontSize: 15 }}>Recurring pull payments on Cardano. Built by Diaguren Labs in Lagos for everyone.</p>
          </div>
          <div>
            <h4>Product</h4>
            <Link to="/app">App</Link><Link to="/merchants">For merchants</Link><Link to="/subscribers">For subscribers</Link><Link to="/agents">For AI agents</Link><Link to="/pricing">Pricing</Link>
          </div>
          <div>
            <h4>Trust</h4>
            <Link to="/proof">Live proof</Link><Link to="/security">Security</Link><Link to="/docs">Docs</Link><a href="https://github.com/GodlyDeveloper1/Yit" target="_blank" rel="noreferrer">GitHub</a>
          </div>
          <div>
            <h4>Company</h4>
            <Link to="/about">About</Link><Link to="/contact">Contact</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link>
          </div>
        </div>
        <div className="bigword">recur</div>
        <div className="base">
          <span>© 2026 Diaguren Labs (RC 9187158). Preprod testnet: test funds only.</span>
          <span className="mono">Made with Aiken · MeshJS · contracts-library</span>
        </div>
      </div>
    </footer>
  );
}
