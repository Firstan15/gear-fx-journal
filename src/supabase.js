import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://qkjvzinnehtkkhtxjuck.supabase.co'

const supabaseKey = 'sb_publishable_9sCZmI1_EXvBabrsfi1o2w_RXw0dIQg'

export const supabase = createClient(
  supabaseUrl,
  supabaseKey
)