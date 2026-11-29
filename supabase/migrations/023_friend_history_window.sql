ALTER TABLE public.friend_requests ADD COLUMN share_past_15d boolean NOT NULL DEFAULT false;
-- NULL preserves access for friendships that already existed before this feature.
ALTER TABLE public.friendships ADD COLUMN a_since timestamptz, ADD COLUMN b_since timestamptz;
