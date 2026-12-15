// Supabase Edge Function (deployed as "swift-responder"): push notifications.
//
// Events (sent by database triggers / pg_cron — see 002_*.sql and 011_*.sql):
//   new_stock   { vehicle_id }  a car was added to stock        → everyone except who added it
//   ready_doing { vehicle_id }  prep of a sold car has started   → "sold alerts" people except who started it
//   ready_done  { vehicle_id }  a sold car is ready to go        → "sold alerts" people except who finished it
//   morning     {}              8am Dublin: today's deliveries    → "sold alerts" people
//   loan_returned { vehicle_id } a car is back from loan          → "loan alerts" people except who returned it
//   viewing_booked { vehicle_id } a viewing was booked on a car   → refresh people except who booked it
//   refresh_doing / refresh_done { vehicle_id } refresh started / done → who booked the viewing
//   issue_added { vehicle_id, issue_id } an issue was noted on a car  → "issue alerts" people except who noted it
//   polish_requested { vehicle_id } Polish was asked for on a car     → the polish team (Polish job ticked)
//   polish_suggested { vehicle_id } the polish team suggests a polish → the sales team
//   smart_requested / smart_suggested { vehicle_id } the same for Smart Repair (054_*.sql)
//   car_sold { vehicle_id, by } a car was marked sold (061_*.sql) → "sale alerts" people except who marked it
//   delivery_moved { vehicle_id } a sold car's delivery day changed (055_*.sql)
//                                → "sold alerts" + sold-cars people + whoever is working on it, except who moved it
//   trade_wash_asked { trade_id } sales asked for a trade car to be washed → refresh people except who asked
//   trade_wash_done  { trade_id } the trade car is washed                 → whoever asked (045_*.sql)
//   supply_added { supply_id }   someone asked for supplies → "supplies alerts" people + sales team, except who asked
//   viewings_soon {}             every 10 min (pg_cron, 050_*.sql): a viewing starts within the hour
//                                → refresh people + who booked it, once per viewing
//   (morning also lists today's viewings for the refresh people + who booked them — 050_*.sql)
//   (morning also tells the sales team about stock cars that just reached 30 days
//    without a drive, and on Mondays how many need one — 054_*.sql)
//   (morning also sends the open issues to the "issue alerts" people — 044_*.sql —
//    and what's still to buy to the "supplies alerts" people — 048_*.sql)
//
// It trusts nothing in the request except the vehicle id: it reloads the data,
// checks the event really just happened, and sends each announcement at most
// once, so calling it by hand can't spam anyone.
//
// Secrets required (Edge Functions → Secrets): VAPID_PRIVATE_KEY, M6_NOTIFY_SECRET
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const VAPID_PUBLIC_KEY =
  "BMFMe6gxKnHFwakeLJEnZIiHGazNLizHwKe2BUJxeYc6Tx-ZAaUnuj23TcrQ_HTxwczOl1Ny1Kj7h9rTGmRZ6E4";
const RECENT_MS = 10 * 60 * 1000;
const TZ = "Europe/Dublin";

webpush.setVapidDetails("https://m6motorsie.github.io", VAPID_PUBLIC_KEY, Deno.env.get("VAPID_PRIVATE_KEY")!);

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Vehicle = Record<string, any>;
const plateOf = (v: Vehicle) => [v.reg_ie, v.reg_imp].filter(Boolean).join(" / ");
const carOf = (v: Vehicle) => [v.make, v.model].filter(Boolean).join(" ") || "Vehicle";
const recent = (ts?: string) => !!ts && Date.now() - new Date(ts).getTime() < RECENT_MS;

// Claim an announcement; false if it was already sent.
async function claim(key: string) {
  const { error } = await db.from("push_log").insert({ key });
  return !error;
}

async function nameOf(id?: string) {
  if (!id) return "Someone";
  const { data } = await db.from("profiles").select("display_name").eq("id", id).maybeSingle();
  return data?.display_name || "Someone";
}

// Dublin wall-clock parts for "now"
function dublinNow() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false,
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

async function send(payload: object, { onlyUsers, exceptUser }: { onlyUsers?: string[]; exceptUser?: string } = {}) {
  if (onlyUsers && !onlyUsers.length) return { sent: 0, subscribers: 0 };
  let query = db.from("push_subscriptions").select("endpoint, p256dh, auth, user_id");
  if (onlyUsers) query = query.in("user_id", onlyUsers);
  if (exceptUser) query = query.neq("user_id", exceptUser);
  const { data: subs } = await query;
  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 * 60 * 12 });
      sent++;
    } catch (err) {
      // Phone unsubscribed or app removed: forget it
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push failed", code, (err as Error).message);
    }
  }));
  return { sent, subscribers: subs?.length ?? 0 };
}

async function soldAlertUsers() {
  const { data } = await db.from("profiles").select("id").eq("sold_alerts", true);
  return (data ?? []).map((p) => p.id as string);
}

async function newStock(vehicle_id: string) {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || v.status !== "stock" || !recent(v.created_at)) return json({ skipped: "not a new stock vehicle" });
  const { error } = await db.from("push_sent").insert({ vehicle_id, event: "new_stock" });
  if (error) return json({ skipped: "already sent" });
  return json(await send({
    title: "🚗 New stock",
    body: [carOf(v), v.color, plateOf(v)].filter(Boolean).join(" · "),
    url: "./?tab=stock",
    tag: `stock-${v.id}`,
  }, { exceptUser: v.created_by ?? undefined }));
}

async function ready(vehicle_id: string, event: "ready_doing" | "ready_done") {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  const doing = event === "ready_doing";
  const ts = doing ? v?.ready_started_at : v?.ready_at;
  if (!v || v.ready_state !== (doing ? "doing" : "done") || !recent(ts)) return json({ skipped: "no such change" });
  if (!(await claim(`${event}:${vehicle_id}:${ts}`))) return json({ skipped: "already sent" });
  const who = await nameOf(v.ready_by);
  const when = [v.delivery_date, v.delivery_time].filter(Boolean).join(" ");
  return json(await send({
    title: doing ? `🔧 ${who} started prep: ${carOf(v)}` : `✅ Ready to go: ${carOf(v)}`,
    body: [plateOf(v), when && `delivery ${when}`, !doing && `by ${who}`].filter(Boolean).join(" · "),
    url: "./?tab=sold",
    tag: `ready-${v.id}`,
  }, { onlyUsers: await soldAlertUsers(), exceptUser: v.ready_by ?? undefined }));
}

// "Thu 11 Dec" for a yyyy-mm-dd date
const dayOf = (d?: string | null) => d
  ? new Intl.DateTimeFormat("en-IE", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`))
  : "";

async function deliveryMoved(vehicle_id: string) {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || v.status !== "in_prep" || !recent(v.delivery_moved_at)) return json({ skipped: "no such change" });
  if (!(await claim(`delivery_moved:${vehicle_id}:${v.delivery_moved_at}`))) return json({ skipped: "already sent" });
  const { data: sold } = await db.from("profiles").select("id").or("sold_alerts.eq.true,handles_sold.eq.true");
  const people = new Set((sold ?? []).map((p) => p.id as string));
  // anyone with a job under way on this car, and whoever is doing the delivery prep
  for (const k of ["first", "polish", "full", "bodykit", "smart"]) {
    if (v[`${k}_state`] === "doing" && v[`${k}_by`]) people.add(v[`${k}_by`]);
  }
  if (v.ready_state !== "pending" && v.ready_by) people.add(v.ready_by);
  const who = await nameOf(v.delivery_moved_by);
  const was = [dayOf(v.delivery_moved_from), v.delivery_moved_from_time].filter(Boolean).join(" ");
  const now = v.delivery_date ? [dayOf(v.delivery_date), v.delivery_time].filter(Boolean).join(" ") : "no date yet";
  const today = dublinNow().date;
  return json(await send({
    title: `📅 Delivery moved: ${carOf(v)}`,
    body: [plateOf(v), `was ${was} → now ${now}`, v.delivery_moved_from === today && "not going out today", `by ${who}`]
      .filter(Boolean).join(" · "),
    url: `./?car=${v.id}`,
    tag: `moved-${v.id}`,
  }, { onlyUsers: [...people], exceptUser: v.delivery_moved_by ?? undefined }));
}

async function carSold(vehicle_id: string, by?: string) {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || !v.sold_at || !recent(v.sold_at)) return json({ skipped: "not a new sale" });
  if (!(await claim(`car_sold:${vehicle_id}:${v.sold_at}`))) return json({ skipped: "already sent" });
  const { data: fans } = await db.from("profiles").select("id").eq("sale_alerts", true);
  const when = v.delivery_date ? [dayOf(v.delivery_date), v.delivery_time].filter(Boolean).join(" ") : "";
  return json(await send({
    title: `💰 Sold: ${carOf(v)}`,
    body: [plateOf(v), v.color, v.seller && `sold by ${v.seller}`, when && `delivery ${when}`]
      .filter(Boolean).join(" · "),
    url: `./?car=${v.id}`,
    tag: `sold-${v.id}`,
  }, { onlyUsers: (fans ?? []).map((p) => p.id as string), exceptUser: by || undefined }));
}

async function loanReturned(vehicle_id: string) {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || v.hold === "loan" || v.status === "delivered" || !recent(v.loan_returned_at)) {
    return json({ skipped: "no such change" });
  }
  if (!(await claim(`loan_returned:${vehicle_id}:${v.loan_returned_at}`))) return json({ skipped: "already sent" });
  const { data: people } = await db.from("profiles").select("id").eq("loan_alerts", true);
  const who = await nameOf(v.loan_returned_by);
  const sold = v.status === "in_prep";
  return json(await send({
    title: `🔁 Back from loan: ${carOf(v)}`,
    body: [plateOf(v), `returned by ${who}`, sold ? "prepare it for delivery (sold)" : "prepare it for stock"].join(" · "),
    url: sold ? "./?tab=sold" : "./?tab=stock",
    tag: `loan-${v.id}`,
  }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: v.loan_returned_by ?? undefined }));
}

// "Today 15:00", "Tomorrow 10:30" or "Fri 9 Oct 11:00" in Dublin time
function whenOf(ts: string) {
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IE", { timeZone: TZ, ...o }).format(d);
  const d = new Date(ts);
  const day = fmt(d, { year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt(new Date(), { year: "numeric", month: "2-digit", day: "2-digit" });
  const tomorrow = fmt(new Date(Date.now() + 864e5), { year: "numeric", month: "2-digit", day: "2-digit" });
  const time = fmt(d, { hour: "2-digit", minute: "2-digit", hour12: false });
  const label = day === today ? "Today" : day === tomorrow ? "Tomorrow" : fmt(d, { weekday: "short", day: "numeric", month: "short" });
  return `${label} ${time}`;
}

async function viewingBooked(vehicle_id: string) {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || !v.viewing_at) return json({ skipped: "no viewing" });
  if (!(await claim(`viewing_booked:${vehicle_id}:${v.viewing_at}`))) return json({ skipped: "already sent" });
  const { data: people } = await db.from("profiles").select("id").eq("does_refresh", true);
  return json(await send({
    title: `👀 Viewing ${whenOf(v.viewing_at)}: ${carOf(v)}`,
    body: [plateOf(v), "refresh needed", v.viewing_note].filter(Boolean).join(" · "),
    url: "./?tab=viewing",
    tag: `viewing-${v.id}`,
  }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: v.viewing_by ?? undefined }));
}

// Who hears about a viewing: the refresh people and whoever booked it
async function viewingPeople(bookers: (string | null | undefined)[]) {
  const { data: people } = await db.from("profiles").select("id").eq("does_refresh", true);
  return [...new Set([...(people ?? []).map((p) => p.id as string), ...bookers.filter(Boolean) as string[]])];
}
const timeOf = (ts: string) => new Intl.DateTimeFormat("en-IE", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts));

// Every 10 minutes: a viewing that starts within the hour gets one reminder
// (not when it was only just booked — the booking push said it already)
async function viewingsSoon() {
  const now = Date.now();
  const { data: cars } = await db.from("vehicles").select("*")
    .gt("viewing_at", new Date(now).toISOString())
    .lte("viewing_at", new Date(now + 60 * 60 * 1000).toISOString())
    .neq("status", "delivered");
  let sent = 0;
  for (const v of cars ?? []) {
    const { data: booked } = await db.from("push_log").select("sent_at")
      .eq("key", `viewing_booked:${v.id}:${v.viewing_at}`).maybeSingle();
    if (booked && now - new Date(booked.sent_at).getTime() < 20 * 60 * 1000) continue;
    if (!(await claim(`viewing_soon:${v.id}:${v.viewing_at}`))) continue;
    const mins = Math.max(1, Math.round((new Date(v.viewing_at).getTime() - now) / 60000));
    const refreshed = v.refresh_state === "done";
    const r = await send({
      title: `⏰ Viewing at ${timeOf(v.viewing_at)} (in ${mins} min): ${carOf(v)}`,
      body: [plateOf(v), refreshed ? "✓ refreshed" : v.refresh_state === "doing" ? "refresh under way" : "⚠ not refreshed yet",
        v.viewing_by && `booked by ${await nameOf(v.viewing_by)}`, v.viewing_note].filter(Boolean).join(" · "),
      url: "./?tab=viewing",
      tag: `viewing-${v.id}`,
    }, { onlyUsers: await viewingPeople([v.viewing_by]) });
    sent += r.sent;
  }
  return json({ checked: cars?.length ?? 0, sent });
}

// 8am: today's viewings (booked days ago too) for the refresh people + who booked them
async function morningViewings(date: string) {
  const dayOf = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  const from = new Date(Date.parse(`${date}T00:00:00Z`) - 2 * 3600e3).toISOString();
  const to = new Date(Date.parse(`${date}T00:00:00Z`) + 26 * 3600e3).toISOString();
  const { data: cars } = await db.from("vehicles").select("*")
    .gte("viewing_at", from).lt("viewing_at", to).neq("status", "delivered").order("viewing_at");
  const today = (cars ?? []).filter((v) => dayOf(v.viewing_at) === date);
  if (!today.length) return null;
  const lines = today.slice(0, 6).map((v) => [timeOf(v.viewing_at), carOf(v), plateOf(v), v.refresh_state === "done" ? "✓" : ""].filter(Boolean).join(" "));
  if (today.length > 6) lines.push(`+${today.length - 6} more`);
  return send({
    title: `👀 Today: ${today.length} viewing${today.length === 1 ? "" : "s"}`,
    body: lines.join("\n"),
    url: "./?tab=viewing",
    tag: `viewings-${date}`,
  }, { onlyUsers: await viewingPeople(today.map((v) => v.viewing_by)) });
}

async function refresh(vehicle_id: string, event: "refresh_doing" | "refresh_done") {
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  const doing = event === "refresh_doing";
  const ts = doing ? v?.refresh_started_at : v?.refresh_at;
  if (!v || !v.viewing_at || v.refresh_state !== (doing ? "doing" : "done") || !recent(ts)) {
    return json({ skipped: "no such change" });
  }
  if (!(await claim(`${event}:${vehicle_id}:${ts}`))) return json({ skipped: "already sent" });
  const who = await nameOf(v.refresh_by);
  return json(await send({
    title: doing ? `🧽 ${who} started the refresh: ${carOf(v)}` : `✅ Refreshed: ${carOf(v)}`,
    body: [plateOf(v), `viewing ${whenOf(v.viewing_at)}`, !doing && `by ${who}`].filter(Boolean).join(" · "),
    url: "./?tab=viewing",
    tag: `refresh-${v.id}`,
  }, { onlyUsers: v.viewing_by ? [v.viewing_by] : [], exceptUser: v.refresh_by ?? undefined }));
}

async function tradeWash(trade_id: string, event: "trade_wash_asked" | "trade_wash_done") {
  const { data: t } = await db.from("trade_cars").select("*").eq("id", trade_id).maybeSingle();
  const asked = event === "trade_wash_asked";
  const ts = asked ? t?.wash_asked_at : t?.wash_at;
  if (!t || t.wash_state !== (asked ? "asked" : "done") || !recent(ts)) return json({ skipped: "no such change" });
  if (!(await claim(`${event}:${trade_id}:${ts}`))) return json({ skipped: "already sent" });
  const car = [t.make, t.model].filter(Boolean).join(" ") || "Trade car";
  if (asked) {
    const { data: people } = await db.from("profiles").select("id").eq("does_refresh", true);
    return json(await send({
      title: `🧽 Wash a trade car: ${car}`,
      body: [t.reg, `asked by ${await nameOf(t.wash_asked_by)}`, t.wash_note].filter(Boolean).join(" · "),
      url: "./?tab=viewing",
      tag: `trade-wash-${t.id}`,
    }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: t.wash_asked_by ?? undefined }));
  }
  return json(await send({
    title: `✅ Washed: ${car}`,
    body: [t.reg, `by ${await nameOf(t.wash_by)}`].filter(Boolean).join(" · "),
    url: "./?tab=trade",
    tag: `trade-wash-${t.id}`,
  }, { onlyUsers: t.wash_asked_by ? [t.wash_asked_by] : [], exceptUser: t.wash_by ?? undefined }));
}

const ISSUE_LABEL: Record<string, string> = {
  mats: "🟫 Mats missing", wheels: "🛞 Wheels / alloys", interior: "🧩 Missing interior part",
  scratch: "🎨 Scratch / paint", other: "⚠️ Issue",
};

async function issueAdded(vehicle_id: string, issue_id?: number) {
  if (!issue_id) return json({ error: "bad request" }, 400);
  const { data: i } = await db.from("vehicle_issues").select("*").eq("id", issue_id).maybeSingle();
  if (!i || i.vehicle_id !== vehicle_id || i.fixed_at || !recent(i.created_at)) return json({ skipped: "no such issue" });
  if (!(await claim(`issue_added:${issue_id}`))) return json({ skipped: "already sent" });
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v) return json({ skipped: "no car" });
  const { data: people } = await db.from("profiles").select("id").eq("issue_alerts", true);
  const sold = v.status === "in_prep";
  return json(await send({
    title: `${ISSUE_LABEL[i.kind] ?? "⚠️ Issue"}: ${carOf(v)}`,
    body: [plateOf(v), i.note, sold ? `sold${v.delivery_date ? ` · delivery ${v.delivery_date}` : ""}` : "stock",
      `noted by ${await nameOf(i.created_by)}`].filter(Boolean).join(" · "),
    url: "./?tab=issues",
    tag: `issue-${issue_id}`,
  }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: i.created_by ?? undefined }));
}

// Polish (044) and Smart Repair (054) work the same way
const QUEUE_JOBS: Record<string, { icon: string; title: string; noun: string; tab: string }> = {
  polish: { icon: "✨", title: "Polish", noun: "a polish", tab: "polish" },
  smart: { icon: "🛠", title: "Smart repair", noun: "a smart repair", tab: "smart" },
};

async function jobRequested(vehicle_id: string, k: string) {
  const J = QUEUE_JOBS[k];
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || v.status === "delivered" || !(v.services ?? []).includes(k) || v[`${k}_state`] === "done"
      || !recent(v.updated_at ?? v.created_at)) return json({ skipped: "no such change" });
  if (!(await claim(`${k}_requested:${vehicle_id}:${v.updated_at ?? v.created_at}`))) return json({ skipped: "already sent" });
  const { data: people } = await db.from("profiles").select("id").contains("services", [k]);
  return json(await send({
    title: `${J.icon} ${J.title}: ${carOf(v)}`,
    body: [plateOf(v), v[`${k}_note`], v.status === "in_prep" && v.delivery_date ? `sold · delivery ${v.delivery_date}` : ""]
      .filter(Boolean).join(" · "),
    url: `./?tab=${J.tab}`,
    tag: `${k}-${v.id}`,
  }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: v[`${k}_asked_by`] ?? undefined }));  // not who added it (060)
}

async function jobSuggested(vehicle_id: string, k: string) {
  const J = QUEUE_JOBS[k];
  const { data: v } = await db.from("vehicles").select("*").eq("id", vehicle_id).maybeSingle();
  if (!v || !v[`${k}_suggested_at`] || !recent(v[`${k}_suggested_at`])) return json({ skipped: "no suggestion" });
  if (!(await claim(`${k}_suggested:${vehicle_id}:${v[`${k}_suggested_at`]}`))) return json({ skipped: "already sent" });
  const { data: people } = await db.from("profiles").select("id").eq("can_testdrive", true);
  const who = await nameOf(v[`${k}_suggested_by`]);
  return json(await send({
    title: `${J.icon} ${who} suggests ${J.noun}: ${carOf(v)}`,
    body: [plateOf(v), v[`${k}_suggest_note`], "approve it on the car"].filter(Boolean).join(" · "),
    url: `./?car=${v.id}`,  // opens that car's card (app v156+)
    tag: `${k}-suggest-${v.id}`,
  }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: v[`${k}_suggested_by`] ?? undefined }));
}

// 8am: stock cars on site 30+ days without a drive → the sales team. A car is
// announced once when it reaches 30 days (again 30 days after each drive);
// on Mondays they also get how many are waiting in all.
const DRIVE_DAYS = 30;
async function morningDrives(date: string) {
  const { data: people } = await db.from("profiles").select("id").eq("can_testdrive", true);
  if (!people?.length) return null;
  const { data: cars, error } = await db.from("vehicles")
    .select("id, make, model, reg_ie, reg_imp, created_at, last_drive_at, hold, stock_status, testdrive_since")
    .eq("status", "stock");
  if (error) return null;  // (before 054 runs)
  const since = (v: Vehicle) => (v.last_drive_at && v.last_drive_at > v.created_at ? v.last_drive_at : v.created_at);
  const days = (v: Vehicle) => Math.floor((Date.now() - new Date(since(v)).getTime()) / 864e5);
  const due = (cars ?? []).filter((v) => !v.hold && v.stock_status !== "due_in" && !v.testdrive_since && days(v) >= DRIVE_DAYS)
    .sort((a, b) => days(b) - days(a));
  if (!due.length) return null;
  const fresh: Vehicle[] = [];
  for (const v of due) if (await claim(`drive_due:${v.id}:${since(v)}`)) fresh.push(v);
  const monday = new Date(`${date}T12:00:00Z`).getUTCDay() === 1;
  if (!fresh.length && !monday) return null;
  const list = (fresh.length ? fresh : due).map((v) => `${carOf(v)} ${plateOf(v)} · ${days(v)} days`);
  return send({
    title: fresh.length
      ? `🚗 ${fresh.length} stock car${fresh.length === 1 ? "" : "s"} need${fresh.length === 1 ? "s" : ""} a drive`
      : `🚗 ${due.length} stock car${due.length === 1 ? "" : "s"} waiting for a drive`,
    body: list.slice(0, 5).join("\n") + (list.length > 5 ? `\n+${list.length - 5} more` : ""),
    url: "./?tab=stock",
    tag: `drives-${date}`,
  }, { onlyUsers: people.map((p) => p.id as string) });
}

// 8am: open issues for the "issue alerts" people (Bart)
async function morningIssues(date: string) {
  const { data: people } = await db.from("profiles").select("id").eq("issue_alerts", true);
  if (!people?.length) return null;
  const { data: issues } = await db.from("vehicle_issues").select("kind, vehicle_id").is("fixed_at", null);
  if (!issues?.length) return null;
  const { data: cars } = await db.from("vehicles").select("id, status, delivery_date")
    .in("id", [...new Set(issues.map((i) => i.vehicle_id))]);
  const byId = new Map((cars ?? []).map((c) => [c.id, c]));
  const open = issues.filter((i) => byId.get(i.vehicle_id) && byId.get(i.vehicle_id)!.status !== "delivered");
  if (!open.length) return null;
  const weekEnd = new Date(Date.parse(`${date}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
  const soon = open.filter((i) => { const c = byId.get(i.vehicle_id)!; return c.status === "in_prep" && c.delivery_date && c.delivery_date <= weekEnd; });
  const mats = open.filter((i) => i.kind === "mats").length;
  return send({
    title: `🛠 ${open.length} open issue${open.length === 1 ? "" : "s"}`,
    body: [soon.length && `${soon.length} on cars going out this week`, mats && `${mats} need mats`].filter(Boolean).join(" · ") || "See the Issues list",
    url: "./?tab=issues",
    tag: `issues-${date}`,
  }, { onlyUsers: people.map((p) => p.id as string) });
}

async function supplyAdded(supply_id: number) {
  const { data: s } = await db.from("supplies").select("*").eq("id", supply_id).maybeSingle();
  if (!s || s.status !== "needed" || !recent(s.requested_at)) return json({ skipped: "no such request" });
  if (!(await claim(`supply_added:${supply_id}`))) return json({ skipped: "already sent" });
  const { data: people } = await db.from("profiles").select("id").or("supply_alerts.eq.true,can_testdrive.eq.true");
  return json(await send({
    title: `🛒 ${await nameOf(s.requested_by)} needs: ${s.item}${s.qty ? ` ×${s.qty}` : ""}`,
    body: s.note || "See the Supplies list",
    url: "./?supplies=1",
    tag: `supply-${supply_id}`,
  }, { onlyUsers: (people ?? []).map((p) => p.id as string), exceptUser: s.requested_by ?? undefined }));
}

// 8am: what's still to buy, for the "supplies alerts" people (Bart)
async function morningSupplies(date: string) {
  const { data: people } = await db.from("profiles").select("id").eq("supply_alerts", true);
  if (!people?.length) return null;
  const { data: items } = await db.from("supplies").select("item, qty").eq("status", "needed")
    .order("requested_at");
  if (!items?.length) return null;
  const names = items.map((i) => `${i.item}${i.qty ? ` ×${i.qty}` : ""}`);
  return send({
    title: `🛒 ${items.length} thing${items.length === 1 ? "" : "s"} to buy`,
    body: names.slice(0, 6).join(", ") + (names.length > 6 ? ` +${names.length - 6} more` : ""),
    url: "./?supplies=1",
    tag: `supplies-${date}`,
  }, { onlyUsers: people.map((p) => p.id as string) });
}

async function morning() {
  const { date, hour } = dublinNow();
  if (hour !== 8) return json({ skipped: `it's ${hour}:00 in Dublin` });
  if (!(await claim(`morning:${date}`))) return json({ skipped: "already sent today" });
  await morningIssues(date).catch((err) => console.error("morning issues failed", (err as Error).message));
  await morningSupplies(date).catch((err) => console.error("morning supplies failed", (err as Error).message));
  await morningViewings(date).catch((err) => console.error("morning viewings failed", (err as Error).message));
  await morningDrives(date).catch((err) => console.error("morning drives failed", (err as Error).message));
  const { data: cars } = await db.from("vehicles").select("*").eq("status", "in_prep");
  const sold = cars ?? [];
  const today = sold.filter((v) => v.delivery_date === date)
    .sort((a, b) => String(a.delivery_time).localeCompare(String(b.delivery_time)));
  const overdue = sold.filter((v) => v.delivery_date && v.delivery_date < date);
  const line = (v: Vehicle) => [v.delivery_time, carOf(v), plateOf(v), v.ready_state === "done" ? "✓ ready" : ""]
    .filter(Boolean).join(" ");
  const lines = today.slice(0, 6).map(line);
  if (today.length > 6) lines.push(`+${today.length - 6} more`);
  if (overdue.length) lines.push(`⚠ ${overdue.length} overdue`);
  return json(await send({
    title: today.length ? `🚗 Today: ${today.length} car${today.length === 1 ? "" : "s"} to deliver` : "🚗 No deliveries today",
    body: lines.join("\n") || `${sold.length} sold car${sold.length === 1 ? "" : "s"} waiting`,
    url: "./?tab=sold",
    tag: `morning-${date}`,
  }, { onlyUsers: await soldAlertUsers() }));
}

Deno.serve(async (req) => {
  const expectedSecret = Deno.env.get("M6_NOTIFY_SECRET");
  if (!expectedSecret) return json({ error: "notification authentication is not configured" }, 503);
  if (req.headers.get("x-m6-notify-secret") !== expectedSecret) {
    return json({ error: "unauthorized" }, 401);
  }
  const { vehicle_id, issue_id, trade_id, supply_id, by, event = "new_stock" } = await req.json().catch(() => ({}));
  if (event === "morning") return morning();
  if (event === "viewings_soon") return viewingsSoon();
  if (event === "supply_added") return supply_id ? supplyAdded(supply_id) : json({ error: "bad request" }, 400);
  if (event === "trade_wash_asked" || event === "trade_wash_done") {
    return trade_id ? tradeWash(trade_id, event) : json({ error: "bad request" }, 400);
  }
  if (!vehicle_id) return json({ error: "bad request" }, 400);
  if (event === "new_stock") return newStock(vehicle_id);
  if (event === "ready_doing" || event === "ready_done") return ready(vehicle_id, event);
  if (event === "loan_returned") return loanReturned(vehicle_id);
  if (event === "delivery_moved") return deliveryMoved(vehicle_id);
  if (event === "car_sold") return carSold(vehicle_id, typeof by === "string" ? by : undefined);
  if (event === "viewing_booked") return viewingBooked(vehicle_id);
  if (event === "refresh_doing" || event === "refresh_done") return refresh(vehicle_id, event);
  if (event === "issue_added") return issueAdded(vehicle_id, issue_id);
  if (event === "polish_requested") return jobRequested(vehicle_id, "polish");
  if (event === "polish_suggested") return jobSuggested(vehicle_id, "polish");
  if (event === "smart_requested") return jobRequested(vehicle_id, "smart");
  if (event === "smart_suggested") return jobSuggested(vehicle_id, "smart");
  return json({ error: "unknown event" }, 400);
});
