-- Runs as its owner: the only way an entry ever leaves the log, and only after 365 days.
create function app.prune_log() returns void language sql security definer set search_path = '' as $$
  delete from app.log where t < now() - interval '365 days'
$$;
--> statement-breakpoint
revoke all on function app.prune_log() from public;
