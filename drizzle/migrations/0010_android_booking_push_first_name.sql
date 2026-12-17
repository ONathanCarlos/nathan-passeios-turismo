-- Per-enrollment opt-in; existing and future enrollments are generic by default.
alter table public.onix_android_booking_push
  add column if not exists show_client_first_name boolean not null default false;
