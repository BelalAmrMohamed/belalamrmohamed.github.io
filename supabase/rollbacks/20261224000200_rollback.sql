-- Deploy the previous sync code first: the current one writes this column.
alter table public.youtube_videos drop column if exists is_vertical;
