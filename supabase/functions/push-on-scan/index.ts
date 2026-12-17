// Sends the "your kid arrived" push. Called by a database webhook on
// attendance_records inserts where method = 'card'.
//
// Secrets it needs (supabase secrets set ...):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "https://esm.sh/web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:hello@vexlap.com";

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

Deno.serve(async (request) => {
  const body = await request.json().catch(() => ({}));
  const recordId: string | undefined = body?.record?.id ?? body?.record_id;
  if (!recordId) return new Response(JSON.stringify({ ok: false, error: "record_id missing" }), { status: 400 });

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const { data: targets, error } = await supabase.rpc("push_targets_for_scan", { p_record_id: recordId });
  if (error) return new Response(JSON.stringify({ ok: false, error: error.message }), { status: 500 });
  if (!targets?.length) return new Response(JSON.stringify({ ok: true, sent: 0 }));

  const first = targets[0];
  const payload = JSON.stringify({
    title: `${first.student_name} وصل`,
    body: `${first.class_name ? first.class_name + " · " : ""}اتسجل حضوره دلوقتي على فيكس لاب.`,
    url: "./family/",
    vibrate: [140, 70, 140],
    tag: "vexlap-arrival",
  });

  let sent = 0;
  const dead: string[] = [];
  for (const target of targets) {
    try {
      await webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        payload,
        { TTL: 600, urgency: "high" },
      );
      sent += 1;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) dead.push(target.endpoint);
    }
  }
  if (dead.length) await supabase.from("push_subscriptions").delete().in("endpoint", dead);
  return new Response(JSON.stringify({ ok: true, sent, dead: dead.length }), {
    headers: { "content-type": "application/json" },
  });
});
