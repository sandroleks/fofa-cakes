import { createClient } from '@supabase/supabase-js';

// Both values are meant to be public. Row-level security protects the data.
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://zytmudmnehjlmmahmlkj.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_lx-BUowcR7xpB92xlUKDOg_yG_6lLn9';

export const supabase = createClient(url, key);
