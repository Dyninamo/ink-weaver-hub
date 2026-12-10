-- 306 S6: request-discovered gauge mappings are a cache; rediscovered on the next request.
DELETE FROM public.venue_station_map WHERE match_type IN ('nearest_auto','same_river_auto');