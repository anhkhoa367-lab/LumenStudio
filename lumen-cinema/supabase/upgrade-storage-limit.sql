-- Run ONLY after upgrading your Supabase project to a plan that supports a 50 GB global upload limit.
-- First change Dashboard > Storage > File size limit to at least 50 GB.
-- Then run this query to raise the private LUMEN CINEMA bucket limit to 50 GB.
update storage.buckets
set file_size_limit = 50000000000
where id = 'cinema-videos'
  and name = 'cinema-videos'
  and public = false;
