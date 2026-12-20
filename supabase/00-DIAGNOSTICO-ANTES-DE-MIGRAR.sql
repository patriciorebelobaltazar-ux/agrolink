-- Só leitura: mostra o estado REAL da base de dados de desenvolvimento antes de aplicar a 0700.
-- Cole no SQL Editor e carregue em Run. Não altera nada.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'reviews' order by ordinal_position;

select policyname, cmd, permissive, qual
  from pg_policies where schemaname = 'public' and tablename = 'reviews';

select proname, pg_get_function_result(oid) as devolve
  from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_review';

select count(*) as avaliacoes_existentes from public.reviews;
