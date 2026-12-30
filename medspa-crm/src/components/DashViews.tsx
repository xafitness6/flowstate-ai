import Link from "next/link";
import type { Decision, LocationStats } from "@/lib/metrics";
import { compact, money, pct } from "@/lib/format";
import { Icon } from "./icons";
import { RevenueChart } from "./RevenueChart";
import { Ring, Spark } from "./ui";

/** Three takes on the owner's front page. Same data, different emphasis. */
export const VIEWS = [["cockpit", "Cockpit"], ["priority", "Priority"], ["briefing", "Briefing"], ["board", "Location board"]] as const;

type Facts = { forecast: number; goal: number; mtd: number; booked14: number; mrr: number; members: number };
type Props = { todo: Decision[]; atStake: number; facts: Facts };

const ICON = { critical: "alert", warning: "money", watch: "box" } as const;
const iconFor = (d: Decision) => (d.href.startsWith("/team") || d.href.includes("unsigned") ? "shield" : d.href === "/tasks" ? "phone" : d.href.includes("lapsed") ? "users" : ICON[d.severity]);
const tone = (d: Decision) => (d.severity === "critical" ? "Urgent" : d.severity === "warning" ? "This week" : "Watch");
const health = (v: number) => (v >= 0.95 ? "good" : v >= 0.85 ? "warning" : "critical");

function Month({ facts }: { facts: Facts }) {
  const at = facts.forecast / (facts.goal || 1);
  return (
    <section className="card month" aria-label="This month">
      <div>
        <div className="eyebrow">Month forecast</div>
        <div className="big">{compact(facts.forecast)} <span className="muted">of {compact(facts.goal)}</span></div>
        <div className="meter" role="img" aria-label={`${pct(at)} of goal`}><i style={{ width: `${Math.min(100, at * 100)}%` }} /></div>
        <div className="small muted">{pct(at)} of goal</div>
      </div>
      <div><b>{compact(facts.mtd)}</b><span className="small muted">collected to date</span></div>
      <div><b>{compact(facts.booked14)}</b><span className="small muted">booked, next 14 days</span></div>
      <div><b>{compact(facts.mrr)}</b><span className="small muted">membership revenue a month · {facts.members} members</span></div>
    </section>
  );
}

function Queue({ items, from }: { items: Decision[]; from: number }) {
  return (
    <>
      {items.map((d, i) => (
        <li className={d.severity} key={d.title}>
          <span className="rank">{from + i}</span>
          <div><strong>{d.title}</strong><div className="small muted">{d.why}</div></div>
          <span className="tag">{tone(d)}</span>
          <b className="num">{compact(d.dollars)}</b>
          <Link className="button ghost" href={d.href} aria-label={`Open: ${d.title}`}>Open</Link>
        </li>
      ))}
    </>
  );
}

const Heading = ({ todo, atStake }: { todo: Decision[]; atStake: number }) => (
  <div className="cardhead"><h2 id="decide">Decide today</h2><span className="small muted">{todo.length} open · {money(atStake)} in play · most urgent first</span></div>
);

const Empty = () => <p className="card good">✓ Nothing needs a decision right now.</p>;

/** Top three side by side, the rest as a ranked queue. */
export function Priority({ todo, atStake, facts, all }: Props & { all: boolean }) {
  return (
    <>
      <section aria-labelledby="decide">
        <Heading todo={todo} atStake={atStake} />
        {!todo.length && <Empty />}
        <ol className="priorities">
          {todo.slice(0, 3).map((d, i) => (
            <li className={`card priority ${d.severity}`} key={d.title}>
              <div className="flag"><span className="rank">{i + 1}</span><Icon name={iconFor(d)} size={16} />{tone(d)}</div>
              <div className="stake">{compact(d.dollars)}<span>{d.basis}</span></div>
              <h3>{d.title}</h3>
              <p className="muted">{d.why}</p>
              <p className="do">{d.action}</p>
              <Link className="button" href={d.href} aria-label={`Open: ${d.title}`}>Open →</Link>
            </li>
          ))}
        </ol>
        {todo.length > 3 && (
          <ol className="card queue" start={4}>
            <Queue items={todo.slice(3, all ? todo.length : 6)} from={4} />
            {todo.length > 6 && <li className="more"><Link href={all ? "/?view=priority" : "/?view=priority&all=1"}>{all ? "Show fewer" : `Show all ${todo.length} decisions`}</Link></li>}
          </ol>
        )}
      </section>
      <Month facts={facts} />
    </>
  );
}

/** One thing at a time: the biggest call gets the stage, everything else waits beside it. */
export function Briefing({ todo, atStake, facts, all }: Props & { all: boolean }) {
  const [first, ...rest] = todo;
  const at = facts.forecast / (facts.goal || 1);
  return (
    <section aria-labelledby="decide">
      <Heading todo={todo} atStake={atStake} />
      <div className="briefing">
        {first ? (
          <article className="spotlight">
            <div className="flag"><span className="rank">1</span>Start here · {tone(first)}</div>
            <div className="stake">{compact(first.dollars)}<span>{first.basis}</span></div>
            <h3>{first.title}</h3>
            <p>{first.why}</p>
            <p className="do">{first.action}</p>
            <Link className="button" href={first.href}>Handle it now →</Link>
            <dl>
              <div><dt>Month forecast</dt><dd>{compact(facts.forecast)}</dd><dd className="sub">{pct(at)} of {compact(facts.goal)}</dd></div>
              <div><dt>Collected</dt><dd>{compact(facts.mtd)}</dd><dd className="sub">month to date</dd></div>
              <div><dt>Booked ahead</dt><dd>{compact(facts.booked14)}</dd><dd className="sub">next 14 days</dd></div>
              <div><dt>Memberships</dt><dd>{compact(facts.mrr)}</dd><dd className="sub">a month · {facts.members}</dd></div>
            </dl>
          </article>
        ) : <Empty />}
        {rest.length > 0 && (
          <ol className="card queue narrow" start={2}>
            <Queue items={rest.slice(0, all ? rest.length : 5)} from={2} />
            {rest.length > 5 && <li className="more"><Link href={all ? "/?view=briefing" : "/?view=briefing&all=1"}>{all ? "Show fewer" : `Show all ${todo.length} decisions`}</Link></li>}
          </ol>
        )}
      </div>
    </section>
  );
}

/** All locations on one screen, each carrying its own decisions. */
export function Board({ todo, atStake, facts, stats }: Props & { stats: LocationStats[] }) {
  const company = todo.filter((d) => !d.locationId);
  return (
    <>
      <Month facts={facts} />
      <section aria-labelledby="decide">
        <Heading todo={todo} atStake={atStake} />
        {!todo.length && <Empty />}
        {company.length > 0 && (
          <div className="strip">
            {company.map((d) => (
              <Link className={`chip ${d.severity}`} href={d.href} key={d.title}>
                <Icon name={iconFor(d)} size={18} /><span><b>{d.title}</b><span className="small muted">{compact(d.dollars)} {d.basis}</span></span>
              </Link>
            ))}
          </div>
        )}
        <div className="board">
          {stats.map((s) => {
            const mine = todo.filter((d) => d.locationId === s.loc.id);
            return (
              <article className={`card column ${health(s.attainment)}`} key={s.loc.id}>
                <Link className="top" href={`/locations/${s.loc.id}`}>
                  <Ring value={s.attainment} />
                  <span><h3>{s.loc.name}</h3><span className="small muted">{compact(s.forecast)} of {compact(s.goal)} · {pct(s.utilization)} full next week</span></span>
                </Link>
                {!mine.length && <p className="good small">✓ Nothing to decide</p>}
                {mine.map((d) => (
                  <Link className={`todo ${d.severity}`} href={d.href} key={d.title}>
                    <span><b>{d.title.replace(`${s.loc.name}: `, "").replace(`${s.loc.name} is pacing`, "Pacing").replace(`${s.loc.name} `, "").replace(/^./, (c) => c.toUpperCase())}</b><span className="small muted">{d.action}</span></span>
                    <strong>{compact(d.dollars)}</strong>
                  </Link>
                ))}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

type Tile = { k: string; v: string; sub: string; delta?: number; spark?: number[] };

/** Numbers and charts up front like an operating console; decisions run down a to-do rail. */
export function Cockpit({ todo, atStake, stats, tiles, weekly, all }: { todo: Decision[]; atStake: number; stats: LocationStats[]; tiles: Tile[]; weekly: { label: string; value: number }[]; all: boolean }) {
  return (
    <div className="cockpit">
      <section className="rail card" aria-labelledby="decide">
        <div className="cardhead"><h2 id="decide">Decide today</h2><span className="count">{todo.length}</span></div>
        <p className="small muted">{money(atStake)} in play · most urgent first</p>
        {!todo.length && <Empty />}
        <ol>
          {todo.slice(0, all ? todo.length : 7).map((d, i) => (
            <li key={d.title}>
              <Link className={`item ${d.severity}`} href={d.href}>
                <span className="dot" aria-hidden="true" />
                <span className="text"><b>{d.title}</b><span className="small muted">{i === 0 ? d.action : tone(d)}</span></span>
                <strong>{compact(d.dollars)}</strong>
              </Link>
            </li>
          ))}
        </ol>
        {todo.length > 7 && <Link className="more" href={all ? "/" : "/?all=1"}>{all ? "Show fewer" : `Show all ${todo.length}`}</Link>}
      </section>

      <div className="main">
        <div className="tiles">
          {tiles.map((t) => (
            <div className="card tile" key={t.k}>
              <div className="small muted">{t.k}</div>
              <div className="v">{t.v}</div>
              <div className="small muted">
                {t.delta !== undefined && Number.isFinite(t.delta) && <span className={`delta ${t.delta >= 0 ? "good" : "critical"}`}>{t.delta >= 0 ? "▲" : "▼"} {Math.abs(Math.round(t.delta * 100))}% </span>}
                {t.sub}
              </div>
              {t.spark && <Spark values={t.spark} />}
            </div>
          ))}
        </div>

        <section className="card">
          <div className="cardhead"><h2>Month goal by location</h2><span className="small muted">weakest first · marker is the goal</span></div>
          <div className="race">
            {stats.map((s) => {
              const max = Math.max(...stats.map((x) => Math.max(x.goal, x.forecast)));
              return (
                <Link href={`/locations/${s.loc.id}`} key={s.loc.id}>
                  <span>{s.loc.name}</span>
                  <span className="lane2"><i className={health(s.attainment)} style={{ width: `${(s.forecast / max) * 100}%` }} /><u style={{ left: `${(s.goal / max) * 100}%` }} /></span>
                  <b>{compact(s.forecast)}</b>
                  <em className={health(s.attainment)}>{pct(s.attainment)}</em>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="card"><div className="cardhead"><h2>Revenue trend</h2><span className="small muted">16 weeks</span></div><RevenueChart data={weekly} /></section>
      </div>
    </div>
  );
}
