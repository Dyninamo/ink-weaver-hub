CREATE TABLE public.fly_colour_requests (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id    text NOT NULL UNIQUE,          -- client-generated, makes retries idempotent
  user_id       uuid NOT NULL DEFAULT auth.uid(),
  fly_id        integer NOT NULL,
  pattern_name  text NOT NULL CHECK (char_length(pattern_name) <= 120),
  colour        text NOT NULL CHECK (char_length(colour) BETWEEN 2 AND 20),
  colour_raw    text CHECK (colour_raw IS NULL OR char_length(colour_raw) <= 40),
  created_at    timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.fly_colour_requests TO authenticated;
GRANT ALL ON public.fly_colour_requests TO service_role;

CREATE INDEX fly_colour_requests_user_idx ON public.fly_colour_requests (user_id);

ALTER TABLE public.fly_colour_requests ENABLE ROW LEVEL SECURITY;

-- Signed-in users add only their own rows.
CREATE POLICY "fly_colour_requests insert own"
  ON public.fly_colour_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

-- Signed-in users read only their own rows.
CREATE POLICY "fly_colour_requests select own"
  ON public.fly_colour_requests FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));