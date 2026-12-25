import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Printer, History, Download, ShoppingCart, TrendingUp, Package, Users, Receipt, Smartphone, Wallet, ScanLine, Search } from "lucide-react";
import { api } from "./api";
import { FormModal, Modal, Table, Stat, money, day, today, type Field, type Row } from "./ui";
import type { User } from "./Login";

export type Data = { products: Row[]; customers: Row[]; suppliers: Row[]; expenses: Row[]; transactions: Row[]; imeis: Row[] };
export type Action = "new" | null;
type Props = { data: Data; reload: () => Promise<void>; query: string; go: (page: string, action?: Action) => void; action: Action; clearAction: () => void };

const periods = ["Today", "This week", "This month", "This year", "All time"];
function inPeriod(value: string, period: string) {
  if (period === "All time") return true;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (period === "This week") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (period === "This month") start.setDate(1);
  if (period === "This year") start.setMonth(0, 1);
  return new Date(value) >= start;
}
const partyName = (t: Row) => t.party && t.party !== "walk-in" ? t.party : t.type === "sale" ? "Walk-in" : "Other";
const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((t, r) => t + f(r), 0);
const matches = (row: Row, q: string) => Object.values(row).join(" ").toLowerCase().includes(q.trim().toLowerCase());

function summary(data: Data, period: string) {
  const list = data.transactions.filter(t => inPeriod(t.date, period));
  const sales = list.filter(t => t.type === "sale"), purchases = list.filter(t => t.type === "purchase");
  const expenses = sum(data.expenses.filter(e => inPeriod(e.date, period)), e => e.amount);
  const revenue = sum(sales, t => t.total), profit = sum(sales, t => t.total - t.unitCost * t.quantity);
  return { list, sales, revenue, profit, expenses, net: profit - expenses, purchased: sum(purchases, t => t.total) };
}
const receivables = (data: Data) => sum(data.customers, c => c.openingBalance) + sum(data.transactions.filter(t => t.type === "sale"), t => t.total - t.paid);
const stockValue = (data: Data) => sum(data.products, p => p.purchasePrice * p.quantity);

/** The saved customer/supplier for a record. Older records only have the typed name. */
function linked(t: Row, person: Row, type: "sale" | "purchase") {
  if (t.type !== type) return false;
  const id = type === "sale" ? t.customer : t.supplier;
  if (id) return id === person._id;
  return (t.party ?? "").toLowerCase() === person.name.toLowerCase() && (!t.phone || !person.phone || t.phone === person.phone);
}

/** One line for each time a phone came into the shop and (maybe) left it again. */
function imeiHistory(data: Data) {
  const oldestFirst = [...data.transactions].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const imeis = new Set<string>([...data.imeis.map(r => r.imei), ...oldestFirst.flatMap(t => t.imeis ?? [])]);
  return [...imeis].flatMap(imei => {
    const cycles: { purchase?: Row; sale?: Row }[] = [];
    for (const t of oldestFirst.filter(t => t.imeis?.includes(imei))) {
      const last = cycles[cycles.length - 1];
      if (t.type === "purchase") cycles.push({ purchase: t });
      else if (last && !last.sale) last.sale = t;
      else cycles.push({ sale: t });
    }
    const record = data.imeis.find(r => r.imei === imei);
    if (!cycles.length) cycles.push({});
    return cycles.map((c, i) => ({ key: `${imei}-${i}`, imei, ...c,
      product: c.sale?.productName ?? c.purchase?.productName ?? data.products.find(p => p._id === record?.product)?.name ?? "Deleted product",
      status: c.sale ? "sold" : "in stock" }));
  });
}

function PeriodSelect({ value, set }: { value: string; set: (v: string) => void }) {
  return <select className="select" value={value} onChange={e => set(e.target.value)}>{periods.map(p => <option key={p}>{p}</option>)}</select>;
}

async function remove(path: string, message: string, reload: () => Promise<void>) {
  if (!confirm(message)) return;
  try { await api(path, "DELETE"); await reload(); } catch (e) { alert((e as Error).message); }
}

/* ---------- Inventory, customers, suppliers, expenses ---------- */
const contact: Field[] = [
  { name: "name", label: "Name", required: true }, { name: "phone", label: "Phone", type: "tel" },
  { name: "address", label: "Address" }, { name: "openingBalance", label: "Opening balance (₨)", type: "number", initial: 0 }];

const config = {
  products: { one: "product", fields: [
    { name: "name", label: "Product name", required: true }, { name: "brand", label: "Brand" }, { name: "model", label: "Model" },
    { name: "category", label: "Category", required: true, initial: "mobile", options: [{ value: "mobile", label: "Mobile" }, { value: "accessory", label: "Accessory" }] },
    { name: "storage", label: "Storage" }, { name: "color", label: "Colour" },
    { name: "purchasePrice", label: "Cost price (₨)", type: "number", required: true, min: 0 },
    { name: "sellingPrice", label: "Selling price (₨)", type: "number", required: true, min: 0 },
    { name: "quantity", label: "Quantity in stock", type: "number", required: true, initial: 0, min: 0 },
    { name: "lowStockThreshold", label: "Low-stock alert at", type: "number", required: true, initial: 3, min: 0 }] as Field[],
    head: ["Product", "Category", "Cost", "Price", "Stock"],
    cells: (r: Row) => [<><b>{r.name}</b><small>{[r.brand, r.model, r.storage, r.color].filter(Boolean).join(" · ")}</small></>, r.category,
      money(r.purchasePrice), money(r.sellingPrice), <span className={`pill ${r.quantity <= r.lowStockThreshold ? "warn" : "ok"}`}>{r.quantity}</span>] },
  customers: { one: "customer", fields: contact, head: ["Name", "Phone", "Address", "Opening balance"],
    cells: (r: Row) => [<b>{r.name}</b>, r.phone || "—", r.address || "—", money(r.openingBalance)] },
  suppliers: { one: "supplier", fields: contact, head: ["Name", "Phone", "Address", "Opening balance"],
    cells: (r: Row) => [<b>{r.name}</b>, r.phone || "—", r.address || "—", money(r.openingBalance)] },
  expenses: { one: "expense", fields: [
    { name: "title", label: "Title", required: true }, { name: "category", label: "Category" },
    { name: "amount", label: "Amount (₨)", type: "number", required: true, min: 0 },
    { name: "date", label: "Date", type: "date", required: true }] as Field[],
    head: ["Title", "Category", "Date", "Amount"],
    cells: (r: Row) => [<b>{r.title}</b>, r.category || "—", day(r.date), money(r.amount)] }
};

export function Records({ kind, data, reload, query, action, clearAction }: Props & { kind: keyof typeof config }) {
  const c = config[kind];
  const [editing, setEditing] = useState<Row | null>(null);
  const [filter, setFilter] = useState("all");
  const [scanning, setScanning] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row | null>(null);
  const person = kind === "customers" || kind === "suppliers";
  const side = kind === "customers" ? "sale" as const : "purchase" as const;
  const unscanned = (p: Row) => p.category === "mobile" ? Math.max(p.quantity - data.imeis.filter(r => r.product === p._id && r.status === "in_stock").length, 0) : 0;
  const blank = () => setEditing(kind === "expenses" ? { date: today() } : {});
  useEffect(() => { if (action === "new") { blank(); clearAction(); } }, [action]);
  const rows = data[kind].filter(r => matches(r, query) && (filter === "all" || (filter === "low" ? r.quantity <= r.lowStockThreshold : r.category === filter)));
  return <section className="card">
    <div className="card-head"><div><b>{rows.length} {c.one}{rows.length === 1 ? "" : "s"}</b></div>
      <div className="row">
        {kind === "products" && <select className="select" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All products</option><option value="mobile">Mobiles</option><option value="accessory">Accessories</option><option value="low">Low stock</option></select>}
        <button className="btn primary" onClick={blank}><Plus size={16}/> Add {c.one}</button></div></div>
    <Table head={[...c.head, ...(person ? [kind === "customers" ? "Phones bought" : "Phones supplied"] : []), "Actions"]} empty={query ? "Nothing matches your search." : `No ${c.one}s yet.`}
      rows={rows.map(r => <tr key={r._id}>{c.cells(r).map((v, i) => <td key={i}>{v}{kind === "products" && i === 4 && unscanned(r) > 0 && <small>{unscanned(r)} without IMEI</small>}</td>)}
        {person && <td>{sum(data.transactions.filter(t => linked(t, r, side)), t => t.imeis?.length ?? 0)}</td>}
        <td><div className="row actions">
          {person && <button className="icon-btn" title="History" onClick={() => setHistory(r)}><History size={16}/></button>}
          {kind === "products" && r.category === "mobile" && <button className="icon-btn" title="Add IMEIs to stock" onClick={() => setScanning(r)}><ScanLine size={16}/></button>}
          <button className="icon-btn" title="Edit" onClick={() => setEditing({ ...r, date: r.date?.slice(0, 10) })}><Pencil size={16}/></button>
          <button className="icon-btn danger" title="Delete" onClick={() => remove(`/${kind}/${r._id}`, `Delete this ${c.one}?`, reload)}><Trash2 size={16}/></button>
        </div></td></tr>)}/>
    {scanning && <FormModal title={`IMEIs for ${scanning.name}`} fields={[{ name: "imeis", label: "Scan one IMEI for each phone", type: "imeis", initial: [] }]}
      onClose={() => setScanning(null)} onSubmit={async v => { await api("/imeis", "POST", { product: scanning._id, imeis: v.imeis }); await reload(); }}/>}
    {history && <Modal title={`${history.name}: ${side}s`} onClose={() => setHistory(null)}>
      <Table head={["IMEI", "Product", "Date", "Total", "Balance due"]} empty={`No ${side}s yet.`}
        rows={data.transactions.filter(t => linked(t, history, side)).map(t => <tr key={t._id}><td>{t.imeis?.length ? t.imeis.map((x: string) => <div key={x}>{x}</div>) : "—"}</td>
          <td>{t.productName}</td><td>{day(t.date)}</td><td>{money(t.total)}</td><td>{money(t.total - t.paid)}</td></tr>)}/>
    </Modal>}
    {editing && <FormModal title={`${editing._id ? "Edit" : "Add"} ${c.one}`} fields={kind === "products"
        ? v => config.products.fields.filter(f => !(f.name === "quantity" && v.category === "mobile")) : c.fields} values={editing} onClose={() => setEditing(null)}
      onSubmit={async v => { if (kind === "products" && v.category === "mobile") v = { ...v, quantity: editing.quantity ?? 0 }; await api(editing._id ? `/${kind}/${editing._id}` : `/${kind}`, editing._id ? "PUT" : "POST", v); await reload(); }}/>}
  </section>;
}

/* ---------- Sales and purchases ---------- */
export function Trades({ type, data, reload, query, go, action, clearAction }: Props & { type: "sale" | "purchase" }) {
  const sale = type === "sale";
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (action === "new") { setAdding(true); clearAction(); } }, [action]);
  const rows = data.transactions.filter(t => t.type === type && matches(t, query));
  const price = (p?: Row) => (sale ? p?.sellingPrice : p?.purchasePrice) ?? "";
  const parties = sale ? data.customers : data.suppliers;
  const isMobile = (id: string) => data.products.find(p => p._id === id)?.category === "mobile";
  // Explains right away why a scanned phone cannot be used.
  function checkImei(imei: string, v: Row) {
    const record = data.imeis.find(r => r.imei === imei);
    if (!sale) return record?.status === "in_stock" ? `IMEI ${imei} is already in your stock.` : null;
    if (!record) return `IMEI ${imei} is not in your stock. Add it through Purchases or Inventory first.`;
    if (record.status !== "in_stock") {
      const t = data.transactions.find(t => t.type === "sale" && t.imeis?.includes(imei));
      return `IMEI ${imei} was already sold${t ? ` to ${partyName(t)} on ${day(t.date)}` : ""}.`;
    }
    return v.product && v.product !== record.product ? `IMEI ${imei} belongs to a different product. Make a separate sale for it.` : null;
  }
  const fields = (v: Row): Field[] => {
    const mobile = isMobile(v.product);
    return [
      ...(v.product && !mobile ? [] : [{ name: "imeis", label: "IMEI (scan one per phone)", type: "imeis", initial: [], check: checkImei }]),
      { name: "product", label: "Product", required: true, options: data.products.map(p => ({ value: p._id, label: `${p.name} (${p.quantity} in stock)` })) },
      { name: "party", label: sale ? "Customer name" : "Bought from (supplier or person)", required: mobile, suggestions: parties.map(p => p.name) },
      { name: "phone", label: "Phone number", type: "tel" },
      { name: "quantity", label: "Quantity", type: "number", required: true, initial: 1, min: 1, readOnly: mobile },
      { name: "unitPrice", label: "Price per unit (₨)", type: "number", required: true, min: 0 },
      { name: "paid", label: "Amount paid (₨)", type: "number", required: true, min: 0 },
      { name: "date", label: "Date", type: "date", required: true, initial: today() }];
  };
  return <section className="card">
    <div className="card-head"><div><b>{rows.length} {type}{rows.length === 1 ? "" : "s"}</b></div>
      <button className="btn primary" onClick={() => setAdding(true)}><Plus size={16}/> New {type}</button></div>
    {!data.products.length && <div className="notice">Add a product first, then you can record a {type}. <button className="link" onClick={() => go("Inventory", "new")}>Add product</button></div>}
    <Table head={["Product", sale ? "Customer" : "Supplier", "Date", "Qty", "Total", "Balance due", "Actions"]} empty={`No ${type}s yet.`}
      rows={rows.map(t => <tr key={t._id}><td><b>{t.productName}</b><small>{t.imeis?.join(", ")}</small></td><td>{partyName(t)}</td><td>{day(t.date)}</td>
        <td>{t.quantity}</td><td>{money(t.total)}</td><td><span className={`pill ${t.total > t.paid ? "warn" : "ok"}`}>{t.total > t.paid ? money(t.total - t.paid) : "Paid"}</span></td>
        <td><button className="icon-btn danger" title="Delete" onClick={() => remove(`/transactions/${t._id}`, `Delete this ${type}? Stock will be adjusted.`, reload)}><Trash2 size={16}/></button></td></tr>)}/>
    {adding && <FormModal title={`New ${type}`} fields={fields} onClose={() => setAdding(false)}
      onChange={(name, v) => {
        const next = { ...v };
        if (name === "party") next.phone = parties.find(p => p.name === v.party)?.phone || next.phone;
        if (name === "imeis") {
          const known = sale && data.imeis.find(r => r.imei === v.imeis[0] && r.status === "in_stock");
          if (known && !next.product) { next.product = known.product; next.unitPrice = price(data.products.find(p => p._id === known.product)); }
          next.quantity = v.imeis.length || 1;
          next.paid = Number(next.quantity) * Number(next.unitPrice);
        }
        if (name === "product") {
          next.unitPrice = price(data.products.find(p => p._id === v.product));
          next.imeis = !isMobile(v.product) ? [] : (v.imeis ?? []).filter((x: string) => !sale || data.imeis.find(r => r.imei === x)?.product === v.product);
          if (isMobile(v.product)) next.quantity = next.imeis.length || 1;
        }
        if (["product", "quantity", "unitPrice"].includes(name)) next.paid = Number(next.quantity) * Number(next.unitPrice);
        return next;
      }}
      footer={v => <div className="total"><span>Total</span><b>{money(Number(v.quantity) * Number(v.unitPrice))}</b></div>}
      onSubmit={async v => { await api("/transactions", "POST", { ...v, type }); await reload(); }}/>}
  </section>;
}

/* ---------- Overview ---------- */
export function Dashboard({ data, go }: Props) {
  const [period, setPeriod] = useState("This month");
  const s = summary(data, period);
  const low = data.products.filter(p => p.quantity <= p.lowStockThreshold);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i);
    return { label: d.toLocaleDateString("en-GB", { weekday: "short" }), value: sum(data.transactions.filter(t => t.type === "sale" && new Date(t.date).toISOString().slice(0, 10) === new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)), t => t.total) }; });
  const max = Math.max(...days.map(d => d.value), 1);
  return <>
    <div className="toolbar"><p>Here is how your shop is doing.</p><PeriodSelect value={period} set={setPeriod}/></div>
    <section className="stats">
      <Stat label="Total sales" value={money(s.revenue)} note={`${s.sales.length} sales · ${period.toLowerCase()}`} tone="blue" icon={<ShoppingCart size={18}/>}/>
      <Stat label="Gross profit" value={money(s.profit)} note="Sales minus item cost" tone="green" icon={<TrendingUp size={18}/>}/>
      <Stat label="Inventory value" value={money(stockValue(data))} note="Current stock at cost" tone="orange" icon={<Package size={18}/>}/>
      <Stat label="Receivables" value={money(receivables(data))} note="Owed by customers" tone="purple" icon={<Users size={18}/>}/>
    </section>
    <section className="quick">
      <button onClick={() => go("Sales", "new")}><ShoppingCart size={18}/> New sale</button>
      <button onClick={() => go("Purchases", "new")}><Package size={18}/> New purchase</button>
      <button onClick={() => go("Inventory", "new")}><Smartphone size={18}/> Add product</button>
      <button onClick={() => go("Expenses", "new")}><Receipt size={18}/> Add expense</button>
    </section>
    <section className="split">
      <article className="card"><div className="card-head"><b>Sales, last 7 days</b></div>
        <div className="chart">{days.map((d, i) => <div key={i} className="bar" title={money(d.value)}><div><i style={{ height: `${(d.value / max) * 100}%` }}/></div><small>{d.label}</small></div>)}</div></article>
      <article className="card"><div className="card-head"><b>Stock alerts</b><button className="link" onClick={() => go("Inventory")}>View inventory</button></div>
        <div className="alerts">{low.length ? low.slice(0, 5).map(p => <div key={p._id}><span>{p.name}</span><span className="pill warn">{p.quantity} left</span></div>) : <p>All clear. No low-stock products.</p>}</div></article>
    </section>
    <section className="card"><div className="card-head"><b>Recent transactions</b><button className="link" onClick={() => go("Reports")}>View reports</button></div>
      <Table head={["Type", "Product", "Date", "Amount"]} empty="No transactions yet."
        rows={data.transactions.slice(0, 6).map(t => <tr key={t._id}><td><span className={`pill ${t.type === "sale" ? "ok" : "info"}`}>{t.type}</span></td><td>{t.productName}</td><td>{day(t.date)}</td><td>{money(t.total)}</td></tr>)}/></section>
  </>;
}

/* ---------- Cash register, reports, invoices, settings ---------- */
export function Cash({ data }: Props) {
  const [period, setPeriod] = useState("Today");
  const list = data.transactions.filter(t => inPeriod(t.date, period));
  const entries = [
    ...list.map(t => ({ id: t._id, date: t.date, label: `${t.type === "sale" ? "Sale" : "Purchase"}: ${t.productName}`, amount: t.type === "sale" ? t.paid : -t.paid })),
    ...data.expenses.filter(e => inPeriod(e.date, period)).map(e => ({ id: e._id, date: e.date, label: `Expense: ${e.title}`, amount: -e.amount }))
  ].sort((a, b) => b.date.localeCompare(a.date));
  const cashIn = sum(entries.filter(e => e.amount > 0), e => e.amount), cashOut = -sum(entries.filter(e => e.amount < 0), e => e.amount);
  return <>
    <div className="toolbar"><p>Money received and paid out.</p><PeriodSelect value={period} set={setPeriod}/></div>
    <section className="stats three">
      <Stat label="Cash in" value={money(cashIn)} note="Paid by customers" tone="green" icon={<TrendingUp size={18}/>}/>
      <Stat label="Cash out" value={money(cashOut)} note="Purchases and expenses" tone="orange" icon={<Receipt size={18}/>}/>
      <Stat label="Net movement" value={money(cashIn - cashOut)} note={period} tone="blue" icon={<Wallet size={18}/>}/>
    </section>
    <section className="card"><Table head={["Entry", "Date", "Amount"]} empty="No cash movement in this period."
      rows={entries.map(e => <tr key={e.id}><td>{e.label}</td><td>{day(e.date)}</td><td className={e.amount < 0 ? "neg" : "pos"}>{money(e.amount)}</td></tr>)}/></section>
  </>;
}

export function Reports({ data }: Props) {
  const [period, setPeriod] = useState("This month");
  const s = summary(data, period);
  const lines: [string, number][] = [["Sales", s.revenue], ["Gross profit", s.profit], ["Expenses", s.expenses], ["Net profit", s.net],
    ["Purchases", s.purchased], ["Inventory value (now)", stockValue(data)], ["Receivables (now)", receivables(data)]];
  function download() {
    const rows = [["Date", "Type", "Product", "Party", "Phone", "IMEI", "Quantity", "Total", "Paid"],
      ...s.list.map(t => [t.date.slice(0, 10), t.type, t.productName, t.party ?? "", t.phone ?? "", (t.imeis ?? []).join(" "), t.quantity, t.total, t.paid])];
    // Prefix formula characters so spreadsheet apps treat them as text.
    const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    link.download = `report-${today()}.csv`; link.click(); URL.revokeObjectURL(link.href);
  }
  return <section className="card">
    <div className="card-head"><b>Business report</b><div className="row"><PeriodSelect value={period} set={setPeriod}/><button className="btn" onClick={download}><Download size={16}/> Export CSV</button></div></div>
    <Table head={["Measure", "Amount"]} empty="" rows={lines.map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{money(v)}</b></td></tr>)}/>
  </section>;
}

function printInvoice(t: Row) {
  const w = window.open("", "_blank", "width=700,height=700");
  if (!w) return alert("Allow pop-ups to print invoices.");
  const safe = (v: unknown) => String(v).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  w.document.write(`<!doctype html><title>Invoice</title><style>body{font-family:sans-serif;padding:32px;color:#111}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}</style>
    <h2>Mobile Shop</h2><p>Invoice INV-${safe(t._id.slice(-6).toUpperCase())}<br>${safe(day(t.date))}<br>Customer: ${safe(partyName(t))}${t.phone ? `<br>Phone: ${safe(t.phone)}` : ""}</p>
    <table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr><tr><td>${safe(t.productName)}${(t.imeis ?? []).map((i: string) => `<br>IMEI: ${safe(i)}`).join("")}</td><td>${t.quantity}</td><td>${money(t.unitPrice)}</td><td>${money(t.total)}</td></tr></table>
    <p>Paid: ${money(t.paid)}<br><b>Balance due: ${money(t.total - t.paid)}</b></p>`);
  w.document.close(); w.focus(); w.print();
}

export function Invoices({ data, query }: Props) {
  const rows = data.transactions.filter(t => t.type === "sale" && matches({ ...t, number: `INV-${t._id.slice(-6)}` }, query));
  return <section className="card"><div className="card-head"><b>{rows.length} invoice{rows.length === 1 ? "" : "s"}</b></div>
    <Table head={["Invoice", "Customer", "Date", "Total", "Actions"]} empty="Invoices appear here after you record a sale."
      rows={rows.map(t => <tr key={t._id}><td><b>INV-{t._id.slice(-6).toUpperCase()}</b></td><td>{partyName(t)}</td><td>{day(t.date)}</td><td>{money(t.total)}</td>
        <td><button className="btn" onClick={() => printInvoice(t)}><Printer size={15}/> Print</button></td></tr>)}/></section>;
}

export function SettingsPage({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return <section className="card settings"><div className="card-head"><b>Account</b></div>
    <dl><dt>Name</dt><dd>{user.name}</dd><dt>Email</dt><dd>{user.email}</dd></dl>
    {done && <div className="notice">Password changed.</div>}
    <button className="btn" onClick={() => { setDone(false); setOpen(true); }}>Change password</button>
    {open && <FormModal title="Change password" onClose={() => setOpen(false)}
      fields={[{ name: "current", label: "Current password", type: "password", required: true }, { name: "next", label: "New password (8+ characters)", type: "password", required: true }]}
      onSubmit={async v => { await api("/auth/password", "POST", v); setDone(true); }}/>}
  </section>;
}

/* ---------- IMEI search ---------- */
export function ImeiSearch({ data }: Props) {
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const rows = imeiHistory(data).filter(l => `${l.imei} ${l.purchase ? partyName(l.purchase) : ""} ${l.purchase?.phone ?? ""} ${l.sale ? partyName(l.sale) : ""} ${l.sale?.phone ?? ""}`.toLowerCase().includes(q));
  const who = (t: Row | undefined, none: string) => t
    ? <td><b>{partyName(t)}</b><small>{[t.phone, day(t.date), money(t.unitPrice)].filter(Boolean).join(" · ")}</small></td>
    : <td>{none}</td>;
  return <section className="card">
    <label className="field"><span>Scan IMEI, or type a customer, supplier or phone number</span>
      <div className="big-search"><Search size={19}/><input autoFocus value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()}
        onKeyDown={e => e.key === "Enter" && e.currentTarget.select()} placeholder="IMEI, name or phone"/></div></label>
    <Table head={["IMEI", "Product", "Status", "Bought from", "Sold to", "Invoice"]} empty={q ? "No phone found." : "No IMEIs saved yet."}
      rows={rows.map(l => <tr key={l.key}><td><b>{l.imei}</b></td><td>{l.product}</td>
        <td><span className={`pill ${l.status === "sold" ? "info" : "ok"}`}>{l.status}</span></td>
        {who(l.purchase, "Opening stock")}{who(l.sale, "—")}
        <td>{l.sale ? <button className="btn" onClick={() => printInvoice(l.sale!)}><Printer size={15}/> INV-{l.sale._id.slice(-6).toUpperCase()}</button> : "—"}</td></tr>)}/>
  </section>;
}
