ALTER TABLE public.session_events
  DROP CONSTRAINT IF EXISTS session_events_weight_lb_bounds;

-- Pounds 0..50. Zero pounds is allowed only with ounces (next constraint).
ALTER TABLE public.session_events
  ADD CONSTRAINT session_events_weight_lb_bounds
    CHECK (weight_lb IS NULL OR (weight_lb >= 0 AND weight_lb <= 50));

ALTER TABLE public.session_events
  ADD CONSTRAINT session_events_weight_oz_bounds
    CHECK (weight_oz IS NULL OR (weight_oz >= 0 AND weight_oz <= 15));

-- "0 lb" with no ounces is not a weight.
ALTER TABLE public.session_events
  ADD CONSTRAINT session_events_weight_nonzero
    CHECK (NOT (weight_lb = 0 AND COALESCE(weight_oz, 0) = 0));

NOTIFY pgrst, 'reload schema';