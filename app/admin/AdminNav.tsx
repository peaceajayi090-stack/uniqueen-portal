import Link from "next/link";

export default function AdminNav({ active }: { active: "chief" | "dashboard" | "leads" | "portfolio" | "assistant" }) {
  const items = [
    ["chief", "/admin/chief", "Today"],
    ["dashboard", "/admin", "Projects"],
    ["leads", "/admin/leads", "Leads"],
    ["portfolio", "/admin/portfolio", "Portfolio"],
    ["assistant", "/admin/assistant", "AI assistant"],
  ] as const;
  return (
    <nav className="tabs" style={{ marginTop: 0 }}>
      {items.map(([k, href, label]) => (
        <Link key={k} href={href} className={active === k ? "active" : ""}>{label}</Link>
      ))}
    </nav>
  );
}
