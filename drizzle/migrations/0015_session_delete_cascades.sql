-- 268: a session's own rows go with it; things that can outlive it only lose the link.
-- Before (live, 2026-12-07): session_trails, session_weather_log, social_cards, notable_fish = NO ACTION.
ALTER TABLE public.session_trails
  DROP CONSTRAINT session_trails_session_id_fkey,
  ADD CONSTRAINT session_trails_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.fishing_sessions(id) ON DELETE CASCADE;

ALTER TABLE public.session_weather_log
  DROP CONSTRAINT session_weather_log_session_id_fkey,
  ADD CONSTRAINT session_weather_log_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.fishing_sessions(id) ON DELETE CASCADE;

ALTER TABLE public.social_cards
  DROP CONSTRAINT social_cards_session_id_fkey,
  ADD CONSTRAINT social_cards_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.fishing_sessions(id) ON DELETE SET NULL;

ALTER TABLE public.notable_fish
  DROP CONSTRAINT notable_fish_session_id_fkey,
  ADD CONSTRAINT notable_fish_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.fishing_sessions(id) ON DELETE SET NULL;