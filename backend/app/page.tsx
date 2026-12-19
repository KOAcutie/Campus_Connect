"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
type User = {
  id: number;
  name: string;
  extension: string;
  role: string;
  available: number;
};
type Ticket = {
  id: number;
  subject: string;
  description: string;
  status: string;
  studentName: string;
  agentName: string | null;
  agentId: number | null;
};
type Call = {
  id: number;
  caller: string;
  callee: string;
  durationSec: number;
  startedAt: number;
  codec: string;
  outcome: string;
};
type Message = {
  id: number;
  senderId: number;
  body: string;
  createdAt: number;
};
type Session = { token: string; user: User };
const time = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
async function api(
  path: string,
  token = "",
  body?: object,
  method = body ? "POST" : "GET",
  signal?: AbortSignal,
) {
  const res = await fetch("/api/" + path, {
    method,
    signal,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed");
  return data;
}
function Brand() {
  return (
    <div className="brand">
      <b aria-hidden>☎</b> CampusConnect
    </div>
  );
}
export default function Home() {
  const [session, set] = useState<Session | null>(null),
    [err, error] = useState(""),
    [busy, working] = useState(false);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    working(true);
    error("");
    try {
      const s: Session = await api(
        "login",
        "",
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      if (s.user.role !== "admin") {
        await api("logout", s.token, {});
        throw Error("An administrator account is required.");
      }
      set(s);
    } catch (e) {
      error((e as Error).message);
    } finally {
      working(false);
    }
  }
  if (session) return <Desk session={session} leave={() => set(null)} />;
  return (
    <main className="entry">
      <form onSubmit={login}>
        <Brand />
        <h1>Admin sign in</h1>
        <label>
          Email address
          <input type="email" autoComplete="username" name="email" required />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            name="password"
            required
          />
        </label>
        {err && <p role="alert">{err}</p>}
        <button disabled={busy}>Sign in</button>
      </form>
    </main>
  );
}
function Desk({
  session: { token, user },
  leave,
}: {
  session: Session;
  leave: () => void;
}) {
  const [users, setUsers] = useState<User[]>([]),
    [tickets, setTickets] = useState<Ticket[]>([]),
    [calls, setCalls] = useState<Call[]>([]);
  const [page, tab] = useState("Tickets"),
    [filter, choose] = useState("All"),
    [err, error] = useState(""),
    [busy, working] = useState(false);
  const [peer, select] = useState(0),
    [inbox, setInbox] = useState<(Message & { peer: number })[]>([]),
    [messages, show] = useState<Message[]>([]),
    [draft, write] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const version = useRef(0);
  const [queue, setQueue] = useState<{
    waiting: number;
    ready: number;
    offline?: boolean;
    agents: { extension: string; status: string }[];
  } | null>(null);
  function report(e: unknown) {
    const message = (e as Error).message;
    if (message.includes("expired")) leave();
    else error(message);
  }
  async function refresh() {
    const id = ++version.current;
    const [u, t, c, i, q] = await Promise.all(
      ["users", "tickets", "calls", "inbox", "queue"].map((path) =>
        api(path, token),
      ),
    );
    if (id === version.current) {
      setUsers(u);
      setTickets(t);
      setCalls(c);
      setInbox(i);
      setQueue(q);
    }
  }
  useEffect(() => {
    const pull = () => refresh().catch(report);
    pull();
    const timer = setInterval(pull, 8000);
    return () => clearInterval(timer);
  }, [token]);
  useEffect(() => {
    if (page !== "Messages" || !peer) return;
    const controller = new AbortController();
    show([]);
    write("");
    async function receive() {
      let cursor = 0;
      while (!controller.signal.aborted) {
        try {
          const rows: Message[] = await api(
            "messages?peer=" + peer + "&wait=1&after=" + cursor,
            token,
            undefined,
            "GET",
            controller.signal,
          );
          if (rows.length && !controller.signal.aborted) {
            cursor = rows[rows.length - 1].id;
            show((prev) => prev.concat(rows));
          }
        } catch (e) {
          if (controller.signal.aborted) return;
          report(e);
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
    }
    receive();
    return () => controller.abort();
  }, [page, peer, token]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);
  async function act(action: () => Promise<void>) {
    working(true);
    error("");
    try {
      await action();
      await refresh();
    } catch (e) {
      report(e);
    } finally {
      working(false);
    }
  }
  function update(body: object) {
    act(() => api("tickets", token, body, "PATCH"));
  }
  const agents = users.filter((u) => u.role === "agent");
  const stats = [
    ["Open tickets", tickets.filter((t) => t.status === "open").length],
    [
      "Assigned",
      tickets.filter((t) => t.agentId && t.status !== "resolved").length,
    ],
    [
      "Queue agents ready",
      queue && !queue.offline ? queue.ready + " / " + queue.agents.length : "—",
    ],
    [
      "Answered calls",
      calls.filter((c) => c.outcome === "answered").length +
        " / " +
        calls.length,
    ],
  ];
  const list = tickets.filter(
    (t) => filter === "All" || t.status === filter.toLowerCase(),
  );
  return (
    <main>
      <header>
        <Brand />
        <span>{user.name}</span>
        <button
          className="plain"
          onClick={() =>
            api("logout", token, {})
              .catch(() => {})
              .finally(leave)
          }
        >
          Sign out
        </button>
      </header>
      <h1>Help desk</h1>
      <section className="stats">
        {stats.map(([label, value]) => (
          <article key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
      {queue && (
        <article className="row">
          <strong>Help desk · 6000</strong>
          {queue.offline ? (
            <small>Queue status unavailable</small>
          ) : (
            <>
              <span>{queue.waiting} waiting</span>
              <small>
                {queue.agents
                  .map((a) => a.extension + " " + a.status)
                  .join("  ·  ")}
              </small>
            </>
          )}
        </article>
      )}
      <nav>
        {["Tickets", "Messages", "People", "Call log"].map((p) => (
          <button
            key={p}
            aria-pressed={page === p}
            onClick={() => {
              tab(p);
              error("");
            }}
          >
            {p}
          </button>
        ))}
      </nav>
      {err && (
        <p role="alert">
          {err} <button onClick={() => act(refresh)}>Retry</button>
        </p>
      )}
      {page === "Tickets" && (
        <>
          <div className="row">
            <h2>Support tickets</h2>
            <select
              aria-label="Status"
              value={filter}
              onChange={(e) => choose(e.target.value)}
            >
              {["All", "Open", "Assigned", "Resolved"].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </div>
          {!list.length && <article>No tickets in this view.</article>}
          {list.map((t) => (
            <article key={t.id}>
              <small>
                #{t.id} · {t.studentName} · {t.status.toUpperCase()}
              </small>
              <h3>{t.subject}</h3>
              <p>{t.description}</p>
              <div className="row">
                {t.status === "resolved" ? (
                  <button
                    onClick={() => update({ id: t.id, status: "open" })}
                    disabled={busy}
                  >
                    Reopen
                  </button>
                ) : (
                  <>
                    <select
                      aria-label={"Assign ticket " + t.id}
                      value={t.agentId ?? ""}
                      disabled={busy}
                      onChange={(e) =>
                        update({ id: t.id, agentId: Number(e.target.value) })
                      }
                    >
                      <option value="" disabled>
                        Assign an agent
                      </option>
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · {a.extension}
                        </option>
                      ))}
                    </select>
                    {t.agentId && (
                      <button
                        disabled={busy}
                        onClick={() => update({ id: t.id, status: "resolved" })}
                      >
                        Resolve
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          ))}
        </>
      )}
      {page === "People" && (
        <>
          <h2>Directory</h2>
          <article>
            <details>
              <summary>Add help desk agent</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  const data = Object.fromEntries(new FormData(f));
                  act(async () => {
                    await api("users", token, { ...data, role: "agent" });
                    f.reset();
                    f.closest("details")?.removeAttribute("open");
                  });
                }}
              >
                <label>
                  Full name
                  <input name="name" required />
                </label>
                <label>
                  Email
                  <input name="email" type="email" required />
                </label>
                <label>
                  Extension (2xxx)
                  <input pattern="2[0-9]{3}" name="extension" required />
                </label>
                <label>
                  Password (12+ characters)
                  <input
                    name="password"
                    autoComplete="new-password"
                    type="password"
                    minLength={12}
                    required
                  />
                </label>
                <button disabled={busy}>Create agent</button>
              </form>
            </details>
          </article>
          {users.map((u) => (
            <article className="row" key={u.id}>
              <div>
                {u.name} · {u.extension}
                <br />
                <small>
                  {u.role}
                  {u.role === "agent"
                    ? u.available
                      ? " · available"
                      : " · away"
                    : ""}
                </small>
              </div>
              {u.id !== user.id && (
                <button
                  onClick={() => {
                    select(u.id);
                    tab("Messages");
                  }}
                >
                  Message
                </button>
              )}
            </article>
          ))}
        </>
      )}
      {page === "Messages" && (
        <>
          <h2>Direct messages</h2>
          {!peer &&
            inbox.map((m) => (
              <article className="row" key={m.peer}>
                <div>
                  <small>
                    {users.find((u) => u.id === m.peer)?.name} ·{" "}
                    {time(m.createdAt)}
                  </small>
                  <div>
                    {m.senderId === user.id ? "You · " : ""}
                    {m.body.slice(0, 90)}
                  </div>
                </div>
                <button disabled={busy} onClick={() => select(m.peer)}>
                  Open
                </button>
              </article>
            ))}
          <article>
            <select
              disabled={busy}
              aria-label="Recipient"
              value={peer}
              onChange={(e) => select(Number(e.target.value))}
            >
              <option value={0}>Choose a contact</option>
              {users
                .filter((u) => u.id !== user.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.extension}
                  </option>
                ))}
            </select>
            {peer > 0 && (
              <>
                <div className="thread">
                  {messages.map((m) => (
                    <p key={m.id}>
                      <small>
                        {m.senderId === user.id
                          ? "You"
                          : users.find((u) => u.id === peer)?.name}{" "}
                        · {time(m.createdAt)}
                      </small>
                      <br />
                      {m.body}
                    </p>
                  ))}
                  <div ref={end} />
                </div>
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(async () => {
                      await api("messages", token, {
                        recipientId: peer,
                        body: draft,
                      });
                      write("");
                    });
                  }}
                >
                  <input
                    disabled={busy}
                    value={draft}
                    aria-label="Message"
                    placeholder="Write a message"
                    maxLength={2000}
                    onChange={(e) => write(e.target.value)}
                  />
                  <button disabled={busy || !draft.trim()}>Send</button>
                </form>
              </>
            )}
          </article>
        </>
      )}
      {page === "Call log" && (
        <>
          <h2>Call log</h2>
          <article className="table">
            <table>
              <thead>
                <tr>
                  {["Started", "Route", "Outcome", "Talk time", "Codec"].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {calls.map((c) => (
                  <tr key={c.id}>
                    <td>{time(c.startedAt)}</td>
                    <td>
                      {c.caller} → {c.callee}
                    </td>
                    <td>{c.outcome}</td>
                    <td>{c.durationSec}s</td>
                    <td>{c.codec || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        </>
      )}
    </main>
  );
}
