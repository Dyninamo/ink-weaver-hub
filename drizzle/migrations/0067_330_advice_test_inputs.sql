CREATE TABLE public.advice_test_inputs (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true,
 label text,
 test_date date,
 test_weather jsonb,
 test_river jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.advice_test_inputs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.advice_test_inputs TO service_role;
ALTER TABLE public.advice_test_inputs ENABLE ROW LEVEL SECURITY;