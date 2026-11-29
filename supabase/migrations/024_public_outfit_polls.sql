CREATE TABLE public_poll_links (
  slug uuid PRIMARY KEY,
  owner uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option_a uuid NOT NULL REFERENCES saved_outfits(id) ON DELETE CASCADE,
  option_b uuid NOT NULL REFERENCES saved_outfits(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL, blind INTEGER NOT NULL CHECK (blind IN (0,1)), CHECK (option_a <> option_b)
);
CREATE INDEX public_poll_owner ON public_poll_links(owner,expires);
CREATE TABLE public_poll_ballots (
  slug uuid NOT NULL REFERENCES public_poll_links(slug) ON DELETE CASCADE,
  voter TEXT NOT NULL, choice TEXT NOT NULL CHECK (choice IN ('A','B')),
  reaction TEXT CHECK (reaction IN ('fire','fit','swap_shoes','too_hot','need_link')),
  PRIMARY KEY (slug,voter)
);
ALTER TABLE public_poll_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_poll_ballots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public_poll_links, public_poll_ballots FROM anon, authenticated;
