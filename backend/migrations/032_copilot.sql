-- D90 (TEST DATABASE): "Ask GEO-CASCADIA", the in-app copilot.
--   1. copilot_chats: one conversation per row, per user. `state` holds what the next question needs: the last result
--      set ("them"), the action waiting for Confirm, the last action's undo. Kept 30 days after its last message
--      (backend/app/copilot.py deletes older ones when a chat is written).
--   2. copilot_messages: the questions and answers (the answer's cards as JSON), the model that answered (a Nova model
--      id, or 'rules' for the built-in fallback), its tokens and its cost in US dollars (Nova only; Google and EC2 are $0).
--   3. user_prefs.copilot: the panel's per-user switches (voice input, read aloud), default off.

create table if not exists copilot_chats (
    id          bigserial primary key,
    user_id     int not null references users(id) on delete cascade,
    title       text,
    state       jsonb not null default '{}'::jsonb,
    is_test     boolean not null default false,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists copilot_chats_user on copilot_chats (user_id, updated_at desc);
alter table copilot_chats enable row level security;

create table if not exists copilot_messages (
    id          bigserial primary key,
    chat_id     bigint not null references copilot_chats(id) on delete cascade,
    role        text not null check (role in ('user', 'assistant')),
    content     jsonb not null,
    lang        text check (lang in ('en', 'ta')),
    model       text,
    tokens_in   int not null default 0,
    tokens_out  int not null default 0,
    usd         numeric(12, 8) not null default 0,
    ms          int,
    at          timestamptz not null default now()
);
create index if not exists copilot_messages_chat on copilot_messages (chat_id, id);
create index if not exists copilot_messages_at on copilot_messages (at);
alter table copilot_messages enable row level security;

alter table user_prefs add column if not exists copilot jsonb not null default '{}'::jsonb;
