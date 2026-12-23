-- After the rows are in: much faster than keeping them up to date row by row.
create index people_toks on registry.people using gin(toks) with (fastupdate = off);
create index people_id on registry.people(id);
create index people_house on registry.people(area, hood_no, house_no) where house_no > 0 and area is not null and hood_no is not null;
create index tok_counts_tok on registry.tok_counts(tok);
create index suggest_vocab_len on registry.suggest_vocab(length(tok), ord);
alter table registry.people alter toks set statistics 1000;
analyze;
