ALTER TABLE public.wt_condition_advice ADD COLUMN IF NOT EXISTS months text NOT NULL DEFAULT '';
ALTER TABLE public.wt_condition_advice DROP CONSTRAINT wt_condition_advice_pkey;
ALTER TABLE public.wt_condition_advice ADD PRIMARY KEY (water_type_id, condition_type, condition_value, months);