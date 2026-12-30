import { requireArea } from "@/lib/auth";
import { changePassword } from "@/lib/actions";
import { Flash, Header, type Search } from "@/components/ui";

export default async function Account({ searchParams }: { searchParams: Search }) {
  const { user } = await requireArea("schedule");
  return (
    <>
      <Header title="My account" sub={`${user.name} · ${user.email}`} />
      <Flash sp={await searchParams} />
      <section className="card" style={{ maxWidth: 420 }}>
        <h2>Change password</h2>
        <form action={changePassword} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <label>Current password<input type="password" name="current" autoComplete="current-password" required style={{ width: "100%" }} /></label>
          <label>New password<input type="password" name="next" autoComplete="new-password" minLength={10} required style={{ width: "100%" }} /></label>
          <button>Change password and sign out other devices</button>
        </form>
      </section>
    </>
  );
}
