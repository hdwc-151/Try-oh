-- Free plan now grants 5 lifetime image credits instead of 10.
alter table public.profiles
  alter column credit_balance set default 5;
