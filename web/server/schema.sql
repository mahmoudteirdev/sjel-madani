-- The registry in Postgres (Neon). Built from the SQLite index by scripts/load-postgres.ts; read-only for the app.
-- Its own schema, never «public»: a hosted data API serves «public» to browsers, and these tables are for our server only.
create schema registry;
revoke all on schema registry from public;

create table registry.meta(key text primary key, value text);
create table registry.govs(code int primary key, name text not null);
create table registry.areas(code int primary key, name text not null);
-- rid is ordered by governorate, then name, so a governorate is one range of rid.
create table registry.gov_ranges(gov int unique, lo int not null, hi int not null);
create table registry.people(
  rid int primary key, id text collate "C" not null,
  first text, father text, grand text, family text, mother text,
  dob text, gov int, area int, hood_no int, house_no int, hood text, nahia int, emp int,
  toks int[] not null -- the words of the name, as vocab.id
);
create table registry.employees(
  rid int primary key, eid text, id text, first text, father text, grand text, family text, dob text,
  job text, grade text, start text, workplace text, person int, link text not null
);
-- One row per word: mode 0 = smart (normalized), 1 = exact. ids of the two modes never meet.
create table registry.vocab(mode int not null, tok text collate "C" not null, id int not null unique, primary key(mode, tok));
-- People per word and governorate: counting a word like «محمد» (a million people) on each search takes seconds.
create table registry.tok_counts(tok int not null, gov int, n int not null);
create table registry.suggest_vocab(tok text collate "C" primary key, display text not null, ord int not null);
create table registry.dup_pairs(a int not null, b int not null, level int not null, ids_close int not null, mother int not null, dob_days int not null, primary key(a, b));
create table registry.geo_counts(gov int, area int, hood_no int, n int not null, emps int not null);
create table registry.name_gender(name text primary key, g text not null);
