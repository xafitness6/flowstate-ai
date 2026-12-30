// Cloudflare entry point: the Next.js app, plus the cron trigger that runs scheduled jobs.
import app from "./.open-next/worker.js";

export default {
  fetch: app.fetch,
  async scheduled(_event, env, ctx) {
    if (!env.MEDSPA_JOBS_KEY) return;
    const req = new Request("https://cron.internal/api/jobs/run", { method: "POST", headers: { authorization: `Bearer ${env.MEDSPA_JOBS_KEY}` } });
    const res = await app.fetch(req, env, ctx);
    console.log("jobs", res.status, await res.text());
  },
};
