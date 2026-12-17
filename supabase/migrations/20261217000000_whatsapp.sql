-- Selah on WhatsApp: subscribers, the KJV text and a log of sent messages.

create table if not exists kjv_verses (
  book    smallint not null,          -- 0 = Genesis ... 65 = Revelation
  chapter smallint not null,          -- 1-based
  verse   smallint not null,          -- 1-based
  text    text     not null,
  primary key (book, chapter, verse)
);

create table if not exists subscribers (
  id              uuid primary key default gen_random_uuid(),
  phone           text not null unique,            -- WhatsApp id: country code + number, digits only
  name            text,
  plan_id         text not null default 'bible',   -- same plan ids as the app: bible, nt, gospels, wisdom
  position        integer not null default 0,      -- index of the next portion to send
  send_time       text not null default '06:30',   -- HH:MM in the subscriber's time zone
  tz              text not null default 'UTC',
  status          text not null default 'pending'  -- pending (signing up), active, paused, stopped, finished
                  check (status in ('pending', 'active', 'paused', 'stopped', 'finished')),
  signup_step     text,                            -- plan, time, or null when done
  opted_in_at     timestamptz,
  streak          integer not null default 0,
  best_streak     integer not null default 0,
  last_read_day   date,                            -- subscriber's local date of the last reading they read
  today_portion   integer,                         -- portion sent most recently
  today_day       date,                            -- local date it was sent for
  today_continued boolean not null default false,  -- rest of that reading already sent
  last_inbound_at timestamptz,                     -- opens WhatsApp's 24-hour reply window
  next_send_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists subscribers_due on subscribers (next_send_at) where status = 'active';

create table if not exists message_log (
  wamid         text primary key,                  -- WhatsApp message id
  subscriber_id uuid references subscribers (id) on delete cascade,
  kind          text not null,                     -- reading, continue, lookup, reply, welcome, milestone
  portion       integer,
  day           date,
  status        text not null default 'sent',      -- sent, delivered, read, failed
  created_at    timestamptz not null default now()
);

create index if not exists message_log_subscriber on message_log (subscriber_id, created_at desc);

-- Only the Edge Functions (service role) touch these tables.
alter table kjv_verses enable row level security;
alter table subscribers enable row level security;
alter table message_log enable row level security;
create policy "anyone can read the KJV" on kjv_verses for select using (true);
