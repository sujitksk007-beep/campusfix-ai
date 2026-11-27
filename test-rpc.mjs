import { createClient } from '@supabase/supabase-js'; 
import fs from 'fs'; 
const env = fs.readFileSync('.env.local', 'utf-8').split('\n').reduce((acc, line) => { 
  const [k, ...v] = line.split('='); 
  if(k && v) acc[k.trim()] = v.join('=').trim().replace(/['"]/g, ''); 
  return acc; 
}, {}); 

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY); 
db.from('staff_hostels').select('*').limit(1).then(console.log).catch(console.error);
