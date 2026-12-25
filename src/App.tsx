import { useCallback, useEffect, useState } from "react";
import { LayoutDashboard, Smartphone, ShoppingCart, Package, Users, Truck, Receipt, Wallet, ChartNoAxesCombined, FileText,
  Settings, ScanLine, Menu, Search, Bell, Plus, LogOut, HelpCircle } from "lucide-react";
import { api } from "./api";
import Login, { type User } from "./Login";
import { Modal } from "./ui";
import { Dashboard, Records, Trades, Cash, Reports, Invoices, ImeiSearch, SettingsPage, type Data, type Action } from "./pages";

const nav = [
  ["Overview", LayoutDashboard], ["IMEI Search", ScanLine], ["Inventory", Smartphone], ["Sales", ShoppingCart],
  ["Purchases", Package], ["Customers", Users], ["Suppliers", Truck],
  ["Expenses", Receipt], ["Cash Register", Wallet], ["Reports", ChartNoAxesCombined],
  ["Invoices", FileText], ["Settings", Settings]
] as const;

const emptyData: Data = { products: [], customers: [], suppliers: [], expenses: [], transactions: [], imeis: [] };

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [active, setActive] = useState("Overview");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Data>(emptyData);
  const [error, setError] = useState("");
  const [bell, setBell] = useState(false);
  const [help, setHelp] = useState(false);
  const [action, setAction] = useState<Action>(null);

  const reload = useCallback(async () => {
    try {
      const keys = Object.keys(emptyData) as (keyof Data)[];
      const lists = await Promise.all(keys.map(k => api(`/${k}`)));
      setData(Object.fromEntries(keys.map((k, i) => [k, lists[i]])) as Data);
      setError("");
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const go = (page: string, next: Action = null) => { setActive(page); setAction(next); setQuery(""); setOpen(false); setBell(false); };
  const low = data.products.filter(p => p.quantity <= p.lowStockThreshold);
  const initials = user.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  const common = { data, reload, query, go, action, clearAction: () => setAction(null) };

  const page = {
    "Overview": <Dashboard {...common}/>,
    "IMEI Search": <ImeiSearch {...common}/>,
    "Inventory": <Records kind="products" {...common}/>,
    "Customers": <Records kind="customers" {...common}/>,
    "Suppliers": <Records kind="suppliers" {...common}/>,
    "Expenses": <Records kind="expenses" {...common}/>,
    "Sales": <Trades type="sale" {...common}/>,
    "Purchases": <Trades type="purchase" {...common}/>,
    "Cash Register": <Cash {...common}/>,
    "Reports": <Reports {...common}/>,
    "Invoices": <Invoices {...common}/>,
    "Settings": <SettingsPage user={user}/>
  }[active];

  return <div>
    {open && <button className="scrim" onClick={() => setOpen(false)} aria-label="Close menu"/>}
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Smartphone size={21}/></div><div><b>Mobile Shop</b><small>Management system</small></div></div>
      <nav>{nav.map(([label, Icon]) => <button key={label} className={`nav-item ${active === label ? "active" : ""}`} onClick={() => go(label)}><Icon size={18}/>{label}
        {label === "Inventory" && low.length > 0 && <i className="nav-badge">{low.length}</i>}</button>)}</nav>
      <div className="sidebar-bottom">
        <button className="nav-item" onClick={() => setHelp(true)}><HelpCircle size={18}/> Help</button>
        <div className="profile"><div className="avatar">{initials}</div><div><b>{user.name}</b><small>Shop owner</small></div>
          <button onClick={onLogout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button></div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar">
        <button className="icon-btn mobile-menu" onClick={() => setOpen(true)} aria-label="Open menu"><Menu/></button>
        <h1>{active}</h1>
        <div className="search"><Search size={16}/><input placeholder={`Search ${["Overview", "IMEI Search"].includes(active) ? "products" : active.toLowerCase()}…`} value={query}
          onChange={e => { setQuery(e.target.value); if (["Overview", "IMEI Search", "Settings", "Cash Register", "Reports"].includes(active)) setActive("Inventory"); }}/></div>
        <div className="bell">
          <button className="icon-btn" aria-label="Notifications" onClick={() => setBell(!bell)}><Bell size={19}/>{low.length > 0 && <i/>}</button>
          {bell && <div className="dropdown"><b>Low stock</b>{low.length ? low.map(p => <button key={p._id} onClick={() => go("Inventory")}><span>{p.name}</span><em>{p.quantity} left</em></button>) : <p>Nothing needs attention.</p>}</div>}
        </div>
        <button className="btn primary" onClick={() => go("Sales", "new")}><Plus size={17}/><span>New sale</span></button>
      </header>
      <div className="content">
        {error && <div className="error">{error} <button className="link" onClick={reload}>Try again</button></div>}
        {page}
      </div>
    </main>
    {help && <Modal title="How to use" onClose={() => setHelp(false)}><ol className="help">
      <li>Add your phones and accessories in <b>Inventory</b>.</li>
      <li>Record stock you buy in <b>Purchases</b>.</li>
      <li>Every mobile needs its IMEI in the purchase and sale form. Phones you already have: use the scan button in <b>Inventory</b>.</li>
      <li><b>IMEI Search</b> shows who you bought a phone from and who you sold it to.</li>
      <li>Record what you sell in <b>Sales</b>. Stock updates by itself.</li>
      <li>Print a bill from <b>Invoices</b>.</li></ol></Modal>}
  </div>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    api<User>("/auth/me").then(setUser).catch(() => {}).finally(() => setChecking(false));
    const out = () => setUser(null);
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, []);
  async function logout() {
    try { await api("/auth/logout", "POST"); setUser(null); } catch (e) { alert((e as Error).message); }
  }
  if (checking) return <div className="loading">Loading…</div>;
  return user ? <Shell user={user} onLogout={logout}/> : <Login onLogin={setUser}/>;
}
