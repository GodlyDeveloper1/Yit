import { Link } from "react-router-dom";

export function NotDeployed() {
  return <div className="empty">Recur hasn't been deployed on this network yet. An admin launches it from <Link className="acid" to="/admin">/admin</Link>.</div>;
}
