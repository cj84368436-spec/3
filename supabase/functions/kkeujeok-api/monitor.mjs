import { authorized } from "../kkeujeok-toss/sessions.mjs";
export async function monitor(db, req, secret, quota) {
  if (!authorized(req.headers.get("x-monitor-key"), secret))
    return new Response(null, { status: 401 });
  const [h] = await db`select film.security_health() h,storage_failures,
   exists(select from film.orphan_paths()) as leaked,
   exists(select from film.toss_pending where created<now()-interval '15 minutes') as pending
   from film.maintenance_health where singleton`;
  const [cost] =
    await db`select coalesce(sum(ceiling) filter(where created>now()-interval '24 hours'),0) as day,
 coalesce(sum(ceiling),0) as month from (select created,ceiling from film.jobs union all
 select created,ceiling from film.erased_costs) q where created>now()-interval '31 days'`;
  const flags = {
    heartbeat: h.h.heartbeat_stale || h.h.consecutive_failures > 0,
    storage: !!(
      h.storage_failures ||
      h.h.cleanup_overdue ||
      h.leaked ||
      h.h.deletions_overdue
    ),
    payment: h.pending || h.h.play_overdue > 0,
    jobs: h.h.stale_jobs > 0 || h.h.recent_generation_failures >= 5,
    budget: !(
      +cost.day + quota.unit <= quota.day &&
      +cost.month + quota.unit <= quota.month
    ),
  };
  return Response.json(flags, { headers: { "Cache-Control": "no-store" } });
}
