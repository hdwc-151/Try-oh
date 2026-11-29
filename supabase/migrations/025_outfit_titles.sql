ALTER TABLE public.saved_outfits ADD COLUMN title text CHECK (length(title) <= 60);
