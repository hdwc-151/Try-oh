CREATE TABLE public.starter_closets (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_ids text[] NOT NULL, revision integer NOT NULL CHECK (revision > 0)
);
ALTER TABLE public.starter_closets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.starter_closets FROM anon, authenticated;
