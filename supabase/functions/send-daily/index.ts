// The database timer calls this every five minutes when someone's word is due.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  const { data } = await db.from("app_config").select("key, value");
  const config = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  if (!config.cron_key || req.headers.get("x-cron-key") !== config.cron_key) return new Response("No", { status: 401 });
  if (!config.vapid) return Response.json({ sent: 0 });

  const keys = JSON.parse(config.vapid);
  webpush.setVapidDetails("https://github.com/mahiipatell/utter", keys.publicKey, keys.privateKey);
  const { data: due, error } = await db.rpc("claim_due");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let sent = 0;
  await Promise.all(due.map(async (d: Record<string, string>) => {
    const everyday = d.section === "everyday";
    const title = !everyday ? `Today’s strange word: ${d.word}`
      : d.instead_of.startsWith("very ") ? `Stop saying “${d.instead_of}”` : `A better way to say “${d.instead_of}”`;
    const body = everyday ? `Today’s word is ${d.word}. Tap to see how to use it.` : "Tap to find out what it means.";
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
        JSON.stringify({ title, body, url: `/?word=${encodeURIComponent(d.word)}` }), { TTL: 43200 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("subscriptions").delete().eq("endpoint", d.endpoint);
      else console.error("push failed", code);
    }
  }));
  return Response.json({ due: due.length, sent });
});
