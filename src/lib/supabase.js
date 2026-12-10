import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = createClient(url, key);
export const ENROLL_URL = import.meta.env.VITE_ENROLL_URL || 'https://enroll.mentorsbusinesscafe.com';

// Call a customer RPC and turn Postgres errors into readable messages.
export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || 'Something went wrong. Please try again.');
  return data;
}
