-- 308: move the id sequence past the highest id already in the table.
-- Only fly_water_type_monthly has a sequence behind id. flies, fly_species_link and
-- fly_monthly_availability have a plain integer id with no default and no identity,
-- so there is no counter to move for them (see 308_response.md).
SELECT setval(pg_get_serial_sequence('public.fly_water_type_monthly', 'id'),
              (SELECT COALESCE(MAX(id), 1) FROM public.fly_water_type_monthly));

DO $$
DECLARE v_last bigint; v_max bigint;
BEGIN
  SELECT last_value INTO v_last FROM public.fly_water_type_monthly_id_seq;
  SELECT MAX(id) INTO v_max FROM public.fly_water_type_monthly;
  IF v_last IS DISTINCT FROM COALESCE(v_max, 1) THEN
    RAISE EXCEPTION '308: sequence % does not equal max(id) %', v_last, v_max;
  END IF;
END $$;