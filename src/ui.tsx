import { useState, type FormEvent, type ReactNode } from "react";
import { X, Inbox } from "lucide-react";

export type Row = Record<string, any>;
export type Field = { name: string; label: string; type?: string; options?: { value: string; label: string }[];
  required?: boolean; initial?: string | number | string[]; min?: number; suggestions?: string[]; readOnly?: boolean;
  check?: (imei: string, v: Row) => string | null };

/** USB barcode scanners type the number and then press Enter, so Enter adds it instead of saving the form. */
function ImeiInput({ value, onChange, check }: { value: string[]; onChange: (v: string[]) => void; check?: (imei: string) => string | null }) {
  const [text, setText] = useState("");
  const [warning, setWarning] = useState("");
  function add(raw: string) {
    const imei = raw.replace(/[\s-]/g, "");
    if (!imei) return;
    if (!/^\d{15}$/.test(imei)) setWarning(`"${imei}" is not an IMEI. It must be 15 digits.`);
    else if (value.includes(imei)) setWarning("That IMEI is already in the list.");
    else {
      const problem = check?.(imei);
      if (problem) setWarning(problem);
      else { onChange([...value, imei]); setWarning(""); }
    }
    setText("");
  }
  return <>
    <div className="row"><input autoFocus inputMode="numeric" placeholder="Scan or type IMEI" value={text} onChange={e => setText(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(text); } }}
      onBlur={() => { if (/^\d{15}$/.test(text)) add(text); }}/>
      <button type="button" className="btn" onClick={() => add(text)}>Add</button></div>
    {warning && <div className="error">{warning}</div>}
    {value.map(imei => <span key={imei} className="chip">{imei}<button type="button" aria-label={`Remove ${imei}`} onClick={() => onChange(value.filter(v => v !== imei))}><X size={13}/></button></span>)}
  </>;
}

export const money = (n: number) => `₨ ${Math.round(n || 0).toLocaleString("en-PK")}`;
export const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="overlay" onKeyDown={e => e.key === "Escape" && onClose()}>
    <div className="modal" role="dialog" aria-label={title}>
      <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
      {children}
    </div>
  </div>;
}

export function FormModal({ title, fields, values, onClose, onSubmit, onChange, footer }: {
  title: string; fields: Field[] | ((v: Row) => Field[]); values?: Row; onClose: () => void; onSubmit: (v: Row) => Promise<void>;
  onChange?: (name: string, v: Row) => Row; footer?: (v: Row) => ReactNode;
}) {
  const list = (v: Row) => typeof fields === "function" ? fields(v) : fields;
  const [form, setForm] = useState<Row>(() => Object.fromEntries(list(values ?? {}).map(f => [f.name, values?.[f.name] ?? f.initial ?? ""])));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (name: string, value: string | string[]) => setForm(old => {
    const next = { ...old, [name]: value };
    return onChange ? onChange(name, next) : next;
  });
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await onSubmit(form); onClose(); } catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return <Modal title={title} onClose={onClose}>
    <form onSubmit={submit}>
      <div className="form-grid">{list(form).map((f, i) => f.type === "imeis"
        ? <div key={f.name} className="field full"><span>{f.label}</span><ImeiInput value={form[f.name] || []} onChange={v => set(f.name, v)} check={f.check && (imei => f.check!(imei, form))}/></div>
        : <label key={f.name} className="field"><span>{f.label}{f.required && <em> *</em>}</span>
        {f.options
          ? <select autoFocus={!i} required={f.required} value={form[f.name]} onChange={e => set(f.name, e.target.value)}>
              <option value="" disabled>Select…</option>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          : <><input list={f.suggestions ? `list-${f.name}` : undefined} autoFocus={!i} type={f.type ?? "text"} min={f.type === "number" ? f.min : undefined} required={f.required} readOnly={f.readOnly}
              value={form[f.name]} onChange={e => set(f.name, e.target.value)}/>
              {f.suggestions && <datalist id={`list-${f.name}`}>{f.suggestions.map((s, n) => <option key={n} value={s}/>)}</datalist>}</>}
      </label>)}</div>
      {footer?.(form)}
      {error && <div className="error">{error}</div>}
      <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
    </form>
  </Modal>;
}

export function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[]; empty: string }) {
  return <div className="table-wrap"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.length ? rows : <tr><td colSpan={head.length}><div className="empty"><Inbox size={26}/><span>{empty}</span></div></td></tr>}</tbody></table></div>;
}

export function Stat({ label, value, note, tone, icon }: { label: string; value: string; note: string; tone: string; icon: ReactNode }) {
  return <article className="card stat"><div className="stat-top"><span>{label}</span><i className={`stat-icon ${tone}`}>{icon}</i></div><h2>{value}</h2><small>{note}</small></article>;
}
