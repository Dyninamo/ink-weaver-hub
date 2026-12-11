-- 312: the day a Ghillie question is about; a cached answer is reused only for the same day.
ALTER TABLE public.user_queries ADD COLUMN IF NOT EXISTS target_date date;