import { useEffect, useState, type FormEvent } from "react";
import { Smartphone, Eye, EyeOff, ShieldCheck, Package, Receipt } from "lucide-react";
import { api } from "./api";

export type User = { name: string; email: string };

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [setup, setSetup] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api("/auth/status").then(s => setSetup(s.needsSetup)).catch(e => setError(e.message)); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { onLogin(await api<User>(setup ? "/auth/setup" : "/auth/login", "POST", form)); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  }
  const bind = (key: keyof typeof form) => ({ value: form[key], required: true, onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });

  return <div className="login">
    <section className="login-art">
      <div className="brand"><div className="brand-mark"><Smartphone size={22}/></div><b>Mobile Shop</b></div>
      <div><h1>Run your shop from one screen.</h1>
        <ul><li><Package size={18}/> Stock and low-stock alerts</li><li><Receipt size={18}/> Sales, purchases and invoices</li><li><ShieldCheck size={18}/> Private, password-protected access</li></ul></div>
      <small>Currency: PKR</small>
    </section>
    <section className="login-form">
      <form onSubmit={submit}>
        <h2>{setup ? "Create owner account" : "Welcome back"}</h2>
        <p>{setup ? "This is a one-time setup for your shop." : "Sign in to continue."}</p>
        {setup && <label className="field"><span>Your name</span><input {...bind("name")} autoComplete="name"/></label>}
        <label className="field"><span>Email</span><input type="email" {...bind("email")} autoComplete="username"/></label>
        <label className="field"><span>Password</span><div className="password">
          <input type={show ? "text" : "password"} minLength={setup ? 8 : undefined} {...bind("password")} autoComplete={setup ? "new-password" : "current-password"}/>
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary wide" disabled={busy}>{busy ? "Please wait…" : setup ? "Create account" : "Sign in"}</button>
      </form>
    </section>
  </div>;
}
