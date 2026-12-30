import { login } from "@/lib/actions";
import { Flash, type Search } from "@/components/ui";

export default async function Login({ searchParams }: { searchParams: Search }) {
  const dev = process.env.NODE_ENV !== "production" && !process.env.MEDSPA_DEMO_PASSWORD;
  return (
    <div className="login card">
      <div className="eyebrow">Medical aesthetics</div>
      <h1>Aurelia</h1>
      <p className="muted">Med spa command center. Sign in.</p>
      <Flash sp={await searchParams} />
      <form action={login}>
        <input name="email" type="email" placeholder="Email" autoComplete="username" required />
        <input name="password" type="password" placeholder="Password" autoComplete="current-password" required />
        <button>Sign in</button>
      </form>
      {dev && (
        <p className="small muted">
          Local demo logins, password <code>glow-demo</code>: owner@glow.demo · manager1@glow.demo · frontdesk1@glow.demo · provider1@glow.demo
        </p>
      )}
    </div>
  );
}
