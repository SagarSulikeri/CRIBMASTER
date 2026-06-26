import React, { useEffect, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, File, Trash, Download, Tag } from "@phosphor-icons/react";

export default function Documents() {
  const [rows, setRows] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [filter, setFilter] = useState("All");

  const refresh = async () => { const r = await api.get("/documents"); setRows(r.data); };
  useEffect(() => { refresh(); }, []);

  const filtered = rows.filter((r) => filter === "All" || r.category === filter);

  const del = async (id) => {
    if (!window.confirm("Delete this document?")) return;
    await api.delete(`/documents/${id}`); refresh();
  };

  return (
    <div className="p-8" data-testid="documents-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 08 · DMS</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Document Management</h1>
          <p className="text-sm text-zinc-400 mt-2">{filtered.length} of {rows.length} documents · SOPs, drawings, certificates, manuals</p>
        </div>
        <div className="flex gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="vlv-input max-w-[180px]">
            {["All", "SOP", "Drawing", "Certificate", "Manual", "Policy"].map((c) => <option key={c}>{c}</option>)}
          </select>
          <button onClick={() => setShowAdd(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="add-document-btn">
            <Plus size={14} weight="bold" /> Upload
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="documents-grid">
        {filtered.length === 0 && <div className="col-span-3 text-center text-zinc-500 py-16">No documents</div>}
        {filtered.map((d) => (
          <div key={d.id} className="bg-[#121212] border border-[#27272A] rounded-sm p-5" data-testid={`doc-${d.id}`}>
            <div className="flex items-start gap-3 mb-3">
              <div className="w-10 h-10 bg-[#FFC800]/10 border border-[#FFC800]/30 flex items-center justify-center rounded-sm">
                <File size={18} weight="duotone" className="text-[#FFC800]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-[0.15em] text-[#FFC800]">{d.category}</p>
                <h3 className="font-semibold mt-1 truncate" title={d.name}>{d.name}</h3>
                <p className="text-xs text-zinc-500 mt-1">{new Date(d.created_at).toLocaleDateString()}</p>
              </div>
            </div>
            {d.description && <p className="text-xs text-zinc-400 mb-3 line-clamp-2">{d.description}</p>}
            {d.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-3">
                {d.tags.map((t, i) => <span key={i} className="text-[10px] bg-[#1E1E1E] border border-[#27272A] px-1.5 py-0.5 rounded-sm text-zinc-400"><Tag size={9} className="inline mr-1" />{t}</span>)}
              </div>
            )}
            <div className="flex gap-2 pt-3 border-t border-[#27272A]">
              <a href={d.file_url} target="_blank" rel="noreferrer" download={d.name} className="flex-1 text-center text-[11px] uppercase tracking-wider text-[#FFC800] font-semibold hover:underline" data-testid={`doc-download-${d.id}`}>
                <Download size={12} className="inline mr-1" /> Open
              </a>
              <button onClick={() => del(d.id)} className="text-zinc-500 hover:text-red-400 text-[11px] uppercase tracking-wider" data-testid={`doc-delete-${d.id}`}>
                <Trash size={12} className="inline" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {showAdd && <UploadModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
    </div>
  );
}

function UploadModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: "", category: "SOP", description: "", tags: "", file_url: "", file_type: "" });
  const [err, setErr] = useState("");

  const onFile = (file) => {
    if (file.size > 5 * 1024 * 1024) { setErr("File too large (max 5MB)"); return; }
    const reader = new FileReader();
    reader.onload = () => setForm({ ...form, file_url: reader.result, file_type: file.type, name: form.name || file.name });
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.file_url) { setErr("Please select a file"); return; }
    try {
      await api.post("/documents", { ...form, tags: form.tags.split(",").map(t => t.trim()).filter(Boolean) });
      onSaved();
    } catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[560px]" data-testid="upload-document-modal">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase" style={{ fontFamily: "Barlow, sans-serif" }}>Upload Document</h2>
          <button onClick={onClose}><X size={18} className="text-zinc-400" /></button>
        </div>
        <form onSubmit={submit} className="p-6 space-y-4">
          <Field label="File (max 5MB)">
            <input type="file" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} className="vlv-input" required data-testid="doc-file" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="vlv-input" data-testid="doc-name" /></Field>
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="vlv-input">
                {["SOP", "Drawing", "Certificate", "Manual", "Policy"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description"><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="vlv-input" /></Field>
          <Field label="Tags (comma-separated)"><input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} className="vlv-input" placeholder="safety, line-EXC, FY25" /></Field>
          {err && <div className="text-xs text-red-400">{err}</div>}
          <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="doc-submit">Upload</button></div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div><label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>{children}</div>;
}
