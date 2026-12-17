import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isTravelDate } from '../_shared/tourAvailability.ts';
const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession:false } });
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'} });
Deno.serve(async req => {
  if(req.method==='OPTIONS') return new Response('ok',{headers:corsHeaders});
  if(req.method!=='POST') return json({ok:false},405);
  try {
    const body = await req.json();
    if(!isTravelDate(body?.date)) return json({ok:false,error:'invalid_input'},400);
    const {data,error} = await client.rpc('tour_day_availability',{p_date:body.date});
    if(error) return json({ok:false,error:'availability_unconfirmed'},503);
    return json({ok:true,days:data});
  } catch { return json({ok:false,error:'invalid_input'},400); }
});
