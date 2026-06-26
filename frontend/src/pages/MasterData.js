import React, { useEffect, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, Trash } from "@phosphor-icons/react";

const TABS = [
  { id: "company", label: "Company" },
  { id: "suppliers", label: "Suppliers", endpoint: "/suppliers", fields: [["name", "Name"], ["contact_person", "Contact Person"], ["mobile", "Mobile"], ["email", "Email"]] },
  { id: "lines", label: "Lines", endpoint: "/lines", fields: [["name", "Name"], ["code", "Code"]] },
  { id: "stations", label: "Stations", endpoint: "/stations", fields: [["name", "Station"], ["parent", "Line Code"]] },
  { id: "brands", label: "Brands", endpoint: "/brands", fields: [["name", "Brand"]] },
  { id: "tool_types", label: "Tool Types", endpoint: "/tool-types", fields: [["name", "Tool Type"]] },
  { id: "categories", label: "Categories", endpoint: "/categories", fields: [["parent", "Main Category"], ["name", "Sub Category"]] },
  { id: "employees", label: "Employees" },
];

export default function MasterData() {
  const [active, setActive] = useState("company");

  return (
    <div className="p-8" data-testid="master-data-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">
            Configuration · Module 08
          </p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Master Data
          </h1>
          <p className="text-sm text-zinc-400 mt-2">
            Single source of truth · Powers every dropdown across the application
          </p>
        </div>
      </div>

      <div className="flex gap-2 border-b border-[#27272A] mb-6 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActive(t.id)}
            data-testid={`tab-${t.id}`}
            className={`px-4 py-2.5 text-xs uppercase tracking-wider font-semibold border-b-2 transition-colors whitespace-nowrap ${
              active === t.id ? "border-[#FFC800] text-white" : "border-transparent text-zinc-500 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {active === "company" && <CompanyTab />}
      {active === "employees" && <EmployeesTab />}
      {TABS.filter((t) => t.endpoint).map((t) =>
        active === t.id ? <GenericTab key={t.id} endpoint={t.endpoint} fields={t.fields} label={t.label} /> : null
      )}
    </div>
  );
}

function CompanyTab() {
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { api.get("/company").then((r) => setData(r.data)); }, []);
  if (!data) return <div className="text-zinc-500">Loading...</div>;

  const save = async () => {
    await api.put("/company", data);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="bg-[#121212] border border-[#27272A] rounded-sm p-6 max-w-xl" data-testid="company-form">
      <div className="space-y-4">
        <Field label="Company Name"><input value={data.company_name} onChange={(e) => setData({ ...data, company_name: e.target.value })} className="vlv-input" data-testid="company-name" /></Field>
        <Field label="Currency"><input value={data.currency} onChange={(e) => setData({ ...data, currency: e.target.value })} className="vlv-input" /></Field>
        <Field label="Financial Year"><input value={data.financial_year} onChange={(e) => setData({ ...data, financial_year: e.target.value })} className="vlv-input" /></Field>
        <Field label="Logo URL"><input value={data.logo_url} onChange={(e) => setData({ ...data, logo_url: e.target.value })} className="vlv-input" /></Field>
        <div className="flex items-center gap-3 pt-2">
          <button onClick={save} className="vlv-btn-primary" data-testid="save-company">Save</button>
          {saved && <span className="text-xs text-green-400">Saved ✓</span>}
        </div>
      </div>
    </div>
  );
}

function EmployeesTab() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ employee_id: "", name: "", password: "", role: "Viewer", department: "", designation: "" });
  const [err, setErr] = useState("");
  const refresh = () => api.get("/auth/users").then((r) => setUsers(r.data));
  useEffect(() => { refresh(); }, []);

  const create = async (e) => {
    e.preventDefault();
    setErr("");
    try {
      await api.post("/auth/users", form);
      setForm({ employee_id: "", name: "", password: "", role: "Viewer", department: "", designation: "" });
      refresh();
    } catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <div className="grid grid-cols-3 gap-6" data-testid="employees-tab">
      <div className="col-span-2 bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Emp ID</th>
              <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Name</th>
              <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Department</th>
              <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Role</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u, i) => (
              <tr key={u.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                <td className="px-4 py-2 font-mono">{u.employee_id}</td>
                <td className="px-4 py-2">{u.name}</td>
                <td className="px-4 py-2 text-zinc-400">{u.department || "—"}</td>
                <td className="px-4 py-2"><span className="text-[10px] uppercase tracking-wider bg-[#FFC800]/10 text-[#FFC800] px-2 py-0.5 rounded-sm border border-[#FFC800]/30">{u.role}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={create} className="bg-[#121212] border border-[#27272A] rounded-sm p-5 space-y-3" data-testid="add-employee-form">
        <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>Add Employee</h3>
        <Field label="Employee ID"><input value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} required className="vlv-input" data-testid="emp-id" /></Field>
        <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="vlv-input" data-testid="emp-name" /></Field>
        <Field label="Password"><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required className="vlv-input" data-testid="emp-password" /></Field>
        <Field label="Department"><input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="vlv-input" /></Field>
        <Field label="Role">
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="vlv-input" data-testid="emp-role">
            {["Administrator", "Tool Manager", "Store Keeper", "Maintenance Engineer", "Production Supervisor", "Auditor", "Viewer"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <button type="submit" className="vlv-btn-primary w-full" data-testid="create-employee">Create User</button>
      </form>
    </div>
  );
}

function GenericTab({ endpoint, fields, label }) {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({});
  const [err, setErr] = useState("");
  const refresh = () => api.get(endpoint).then((r) => setRows(r.data));
  useEffect(() => { setForm({}); refresh(); }, [endpoint]);

  const add = async (e) => {
    e.preventDefault();
    setErr("");
    try { await api.post(endpoint, form); setForm({}); refresh(); }
    catch (e) { setErr(formatApiError(e)); }
  };

  const del = async (id) => {
    await api.delete(`${endpoint}/${id}`);
    refresh();
  };

  return (
    <div className="grid grid-cols-3 gap-6" data-testid={`tab-content-${label.toLowerCase()}`}>
      <div className="col-span-2 bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              {fields.map(([k, l]) => <th key={k} className="text-left px-4 py-2 text-[10px] font-mono uppercase">{l}</th>)}
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                {fields.map(([k]) => <td key={k} className="px-4 py-2">{r[k] || "—"}</td>)}
                <td className="px-2 py-2">
                  <button onClick={() => del(r.id)} className="text-zinc-500 hover:text-red-400" data-testid={`delete-${label.toLowerCase()}-${i}`}><Trash size={14} /></button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={fields.length + 1} className="px-4 py-6 text-center text-zinc-500">No entries</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <form onSubmit={add} className="bg-[#121212] border border-[#27272A] rounded-sm p-5 space-y-3" data-testid={`add-${label.toLowerCase()}-form`}>
        <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>Add {label.slice(0, -1)}</h3>
        {fields.map(([k, l]) => (
          <Field key={k} label={l}>
            <input value={form[k] || ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} required={k === "name"} className="vlv-input" data-testid={`field-${k}`} />
          </Field>
        ))}
        {err && <div className="text-xs text-red-400">{err}</div>}
        <button type="submit" className="vlv-btn-primary w-full flex items-center justify-center gap-2" data-testid={`submit-${label.toLowerCase()}`}>
          <Plus size={14} weight="bold" /> Add
        </button>
      </form>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>
      {children}
    </div>
  );
}
