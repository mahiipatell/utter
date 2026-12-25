// The app calls this to switch the daily word on or off.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Only real push services, so nobody can point our server at other addresses.
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const validEndpoint = (s: unknown) => {
  try {
    const u = new URL(String(s));
    return u.protocol === "https:" && HOSTS.some((h) => h.test(u.hostname)) && String(s).length < 1000;
  } catch { return false; }
};

// The push keys are made once, on the first call, and never leave the server.
async function vapid() {
  const read = async () => (await db.from("app_config").select("value").eq("key", "vapid").maybeSingle()).data?.value;
  let value = await read();
  if (!value) {
    await db.from("app_config").upsert({ key: "vapid", value: JSON.stringify(webpush.generateVAPIDKeys()) }, { onConflict: "key", ignoreDuplicates: true });
    value = await read();
  }
  return JSON.parse(value!);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return reply({ key: (await vapid()).publicKey });
  if (req.method !== "POST") return reply({ error: "Not allowed" }, 405);

  const b = await req.json().catch(() => ({}));
  const endpoint = b?.subscription?.endpoint;
  if (!validEndpoint(endpoint)) return reply({ error: "That is not a push address" }, 400);

  if (b.off) {
    await db.from("subscriptions").delete().eq("endpoint", endpoint);
    return reply({ ok: true });
  }

  // The phone sends the words it has chosen for the next days. If it sends none, everyone's shared list is used.
  const plan = Array.isArray(b.words) ? b.words.slice(0, 60).filter((w: unknown) => typeof w === "string" && /^[a-z]{2,20}$/.test(w)) : [];
  const planDay = Number.isInteger(b.day) && b.day >= 0 && b.day < 100000 ? b.day : 0;

  const { p256dh, auth } = b.subscription.keys ?? {};
  const minute = Number(b.minute);
  const okKeys = typeof p256dh === "string" && typeof auth === "string" && p256dh.length < 200 && auth.length < 100;
  if (!okKeys || !Number.isInteger(minute) || minute < 0 || minute > 1439 || !["everyday", "strange"].includes(b.section)) {
    return reply({ error: "Something is missing" }, 400);
  }
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: String(b.tz), hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  } catch { return reply({ error: "Unknown time zone" }, 400); }

  // If today's time has already gone, start tomorrow.
  const passed = Number(parts.hour) * 60 + Number(parts.minute) >= minute;
  // A quiet call only refreshes the words. It must not change when the last one was sent.
  if (b.quiet) {
    const { data, error } = await db.from("subscriptions").update({ p256dh, auth, section: b.section, minute, tz: String(b.tz), plan, plan_day: planDay })
      .eq("endpoint", endpoint).select("endpoint");
    if (error) return reply({ error: "Could not save" }, 500);
    if (data.length) return reply({ ok: true });
  }
  const { error } = await db.from("subscriptions").upsert({
    endpoint, p256dh, auth, section: b.section, minute, tz: String(b.tz), plan, plan_day: planDay,
    last_sent: passed ? `${parts.year}-${parts.month}-${parts.day}` : null,
  });
  if (error) return reply({ error: "Could not save" }, 500);

  if (b.quiet) return reply({ ok: true });

  const k = await vapid();
  webpush.setVapidDetails("https://github.com/mahiipatell/utter", k.publicKey, k.privateKey);
  const h = Math.floor(minute / 60);
  const time = `${(h + 11) % 12 + 1}:${String(minute % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh, auth } },
      JSON.stringify({ title: "You’re all set", body: `Your word will arrive every day at ${time}.`, url: "/" }), { TTL: 600 });
  } catch (e) {
    console.error("welcome failed", (e as { statusCode?: number }).statusCode);
    await db.from("subscriptions").delete().eq("endpoint", endpoint);
    return reply({ error: "Your phone refused the notification" }, 502);
  }
  return reply({ ok: true, startsTomorrow: passed });
});
