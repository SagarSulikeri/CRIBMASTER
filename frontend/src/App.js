import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Inventory from "@/pages/Inventory";
import Transactions from "@/pages/Transactions";
import MasterData from "@/pages/MasterData";
import Assets from "@/pages/Assets";
import Audits from "@/pages/Audits";
import Calibration from "@/pages/Calibration";
import ToolSummary from "@/pages/ToolSummary";
import Production from "@/pages/Production";
import ScrapRegister from "@/pages/ScrapRegister";
import Reports from "@/pages/Reports";
import Layout from "@/components/Layout";

function Protected({ children }) {
  const { user } = useAuth();
  if (user === null)
    return (
      <div className="min-h-screen bg-[#0A0A0A] text-zinc-500 flex items-center justify-center font-mono text-xs uppercase tracking-widest">
        Checking session…
      </div>
    );
  if (!user) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<Protected><Dashboard /></Protected>} />
            <Route path="/inventory" element={<Protected><Inventory /></Protected>} />
            <Route path="/assets" element={<Protected><Assets /></Protected>} />
            <Route path="/calibration" element={<Protected><Calibration /></Protected>} />
            <Route path="/tool-summary" element={<Protected><ToolSummary /></Protected>} />
            <Route path="/audits" element={<Protected><Audits /></Protected>} />
            <Route path="/scrap" element={<Protected><ScrapRegister /></Protected>} />
            <Route path="/production" element={<Protected><Production /></Protected>} />
            <Route path="/transactions" element={<Protected><Transactions /></Protected>} />
            <Route path="/reports" element={<Protected><Reports /></Protected>} />
            <Route path="/master" element={<Protected><MasterData /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
