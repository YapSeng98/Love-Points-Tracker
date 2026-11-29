-- 我们的家 🔊: the couple's own songs (asked 2026-11-30, 「加歌：上传自己的歌」).
-- Apply with:  npx supabase db query --remote -f supabase/sql/2026-11-30-songs.sql   (agent mode needs the user's yes)
--
-- A song is a file in the private "songs" bucket plus a row here. Nothing of it is public: the app gets a signed URL
-- for one song at a time from the songs function, downloads it once and keeps it on the phone. Up to 20 songs a
-- couple, 10 MB each (the function keeps both rules; the bucket's limit is the backstop for the size).

create table if not exists public.songs (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  char       text not null check (char in ('char1', 'char2')),
  title      text not null check (char_length(title) between 1 and 40),
  path       text not null unique,
  size       integer not null check (size > 0 and size <= 10485760),
  duration   real not null check (duration > 0 and duration < 3600),
  created_at timestamptz not null default now()
);
create index if not exists songs_match_idx on public.songs (match_id, created_at);

-- RLS on with NO policies: only the songs function (service role) reads or writes it.
alter table public.songs enable row level security;

-- The private bucket. No storage policies for it either: a session token can't list, read or write it directly;
-- uploads go through a signed upload URL the function hands out for one path, downloads through a signed URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('songs', 'songs', false, 10485760,
        array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
              'audio/wave', 'audio/ogg', 'audio/webm', 'audio/flac', 'audio/x-flac'])
on conflict (id) do nothing;
