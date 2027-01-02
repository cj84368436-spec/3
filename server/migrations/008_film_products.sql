begin;
-- Preserve the quantity actually sold. Never reprice or resize a historical sale.
alter table film.sales drop constraint sales_units_check,
 add constraint sales_sku_units_check check (
   (sku, units) in (('kkeujeok.film.10', 10), ('kkeujeok.film.25', 25),
                    ('kkeujeok.film.12', 12), ('kkeujeok.film.30', 30))
 );
commit;
