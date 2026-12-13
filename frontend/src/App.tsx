import { Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import Admin from "./pages/Admin";
import AppPage from "./pages/AppPage";
import Home from "./pages/Home";
import { About, Agents, Contact, Docs, Merchants, Pricing, Privacy, Security, Subscribers, Terms } from "./pages/Info";
import Pay from "./pages/Pay";
import Proof from "./pages/Proof";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/app" element={<AppPage />} />
        <Route path="/pay/:plan" element={<Pay />} />
        <Route path="/proof" element={<Proof />} />
        <Route path="/merchants" element={<Merchants />} />
        <Route path="/subscribers" element={<Subscribers />} />
        <Route path="/agents" element={<Agents />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/security" element={<Security />} />
        <Route path="/docs" element={<Docs />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<div className="wrap page-head"><h1>Not found.</h1></div>} />
      </Routes>
    </Layout>
  );
}
