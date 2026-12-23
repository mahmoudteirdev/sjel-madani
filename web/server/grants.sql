-- What the app may do with the registry: read it. Run after every load, since loading creates the tables again.
-- The role is made by scripts/setup-db.ts; a database without it (the tests) needs no grants.
do $$ begin
  if exists (select from pg_roles where rolname = 'sjel_reader') then
    grant usage on schema registry to sjel_reader;
    grant select on all tables in schema registry to sjel_reader;
  end if;
end $$;
