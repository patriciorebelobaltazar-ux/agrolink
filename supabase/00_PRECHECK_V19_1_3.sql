-- AgroLink Moçambique V19.1.3 — PRÉ-VERIFICAÇÃO READ-ONLY
-- Executar antes da migration de notificações. Este ficheiro só consulta metadados e dados; não altera nada.

-- 1) Confirmar colunas usadas pela função de notificações.
select column_name, data_type, udt_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'notifications'
  and column_name in ('user_id', 'kind', 'title', 'body', 'quotation_id')
order by ordinal_position;

-- 2) Verificar se kind é texto ou enum e, se for enum, listar os valores permitidos.
select n.nspname as schema_name, t.typname as type_name, t.typtype,
       e.enumlabel as enum_value
from pg_type t
join pg_namespace n on n.oid = t.typnamespace
left join pg_enum e on e.enumtypid = t.oid
where t.oid = (
  select a.atttypid
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace ns on ns.oid = c.relnamespace
  where ns.nspname = 'public' and c.relname = 'notifications'
    and a.attname = 'kind' and not a.attisdropped
);

-- 3) Confirmar a definição actual da função que será substituída.
select pg_get_functiondef('public.submit_review(uuid,integer,text)'::regprocedure) as current_submit_review;

-- 4) Confirmar as colunas de reviews usadas pela publicação bilateral.
select column_name, data_type, udt_name, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'reviews'
  and column_name in ('quotation_id', 'reviewer_id', 'reviewed_id', 'rating', 'comment', 'published_at')
order by ordinal_position;
