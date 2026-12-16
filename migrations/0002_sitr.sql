create table if not exists scripts (
  id text primary key,
  user_id text not null,
  name text not null,
  lang text not null default 'lua' check (lang in ('lua', 'js')),
  body text not null,
  status text not null default 'live' check (status in ('live', 'paused', 'killed')),
  notice text not null default '',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scripts_user_idx on scripts (user_id, updated_at desc);

create table if not exists script_keys (
  id text primary key,
  user_id text not null,
  script_id text not null references scripts (id) on delete cascade,
  token text not null unique,
  label text not null default '',
  revoked boolean not null default false,
  hwid text not null default '',
  notice text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists script_keys_owner_idx on script_keys (user_id, script_id);

create table if not exists runners (
  id text primary key,
  user_id text not null,
  script_id text not null references scripts (id) on delete cascade,
  key_id text not null references script_keys (id) on delete cascade,
  hwid text not null default '',
  hits integer not null default 1,
  last_seen timestamptz not null default now(),
  unique (key_id, hwid)
);

create index if not exists runners_script_idx on runners (user_id, script_id, last_seen desc);

create table if not exists script_messages (
  id text primary key,
  user_id text not null,
  script_id text not null references scripts (id) on delete cascade,
  key_id text,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists script_messages_script_idx on script_messages (script_id, created_at desc);
