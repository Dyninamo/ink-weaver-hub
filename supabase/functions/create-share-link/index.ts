import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { SITE_URL } from "../_shared/site.ts";
import { buildSessionCard } from "./card.ts";
import { linkExpiry } from "./expiry.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateToken(length = 8): string {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => CHARS[b % CHARS.length]).join('');
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    );

    // Verify auth
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    );
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get profile
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('profile_id, display_name')
      .eq('id', user.id)
      .single();

    if (!profile) {
      return new Response(
        JSON.stringify({ error: 'Profile not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json();
    const { type, session_id, group_id, card_snapshot, keep } = body;
    if (keep !== undefined && typeof keep !== "boolean") return new Response(JSON.stringify({error:"Invalid keep"}),{status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
    const expires_at = linkExpiry(keep === true);

    if (!type || !['session', 'group_invite'].includes(type)) {
      return new Response(
        JSON.stringify({ error: 'Invalid type. Must be "session" or "group_invite"' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const refuse = (status: number, error: string) => new Response(
      JSON.stringify({ error }),
      { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

    let token: string;
    let snapshot: Record<string, unknown>;

    if (type === 'session') {
      if (typeof session_id !== 'string' || !session_id || !card_snapshot) {
        return refuse(400, 'session_id and card_snapshot required');
      }
      // 304: only your own session (or an admin). The name, venue, date and fish count on the
      // card come from the server's rows; the rest of card_snapshot is known keys only, capped.
      const { data: session, error: sessionErr } = await supabase
        .from('fishing_sessions')
        .select('id, user_id, venue_name, session_date')
        .eq('id', session_id)
        .maybeSingle();
      if (sessionErr) {
        console.error('create-share-link session read failed:', sessionErr.message);
        return refuse(500, 'Internal error');
      }
      let allowed = !!session && session.user_id === user.id;
      if (session && !allowed && user.email) {
        const { data: adminRow } = await supabase
          .from('app_admins').select('email').eq('email', user.email.toLowerCase()).maybeSingle();
        allowed = !!adminRow;
      }
      if (!session || !allowed) return refuse(403, 'not your session');

      const { count: nFish, error: fishErr } = await supabase
        .from('session_events')
        .select('id', { count: 'exact', head: true })
        .eq('session_id', session_id)
        .eq('event_type', 'catch');
      if (fishErr) console.error('create-share-link catch count failed:', fishErr.message);

      // The name on the card is the session owner's, also when an admin makes the link.
      let ownerName = profile.display_name;
      if (session.user_id !== user.id) {
        const { data: ownerProfile } = await supabase
          .from('user_profiles').select('display_name').eq('id', session.user_id).maybeSingle();
        ownerName = ownerProfile?.display_name ?? null;
      }
      const built = buildSessionCard({
        display_name: ownerName,
        venue_name: session.venue_name,
        session_date: session.session_date,
        n_fish: nFish ?? 0,
      }, card_snapshot);
      if (!built.ok) return refuse(400, built.error);
      snapshot = built.card;
      token = generateToken(8);
    } else {
      // group_invite
      if (typeof group_id !== 'string' || !group_id) return refuse(400, 'group_id required');

      // 304: only an active member of the group, or its owner, may read or create its invite code.
      const { data: group } = await supabase
        .from('social_groups')
        .select('name, invite_code, created_by_profile_id')
        .eq('group_id', group_id)
        .maybeSingle();
      let member = !!group && group.created_by_profile_id === profile.profile_id;
      if (group && !member) {
        const { data: membership } = await supabase
          .from('group_memberships')
          .select('membership_id')
          .eq('group_id', group_id)
          .eq('profile_id', profile.profile_id)
          .eq('status', 'active')
          .limit(1);
        member = (membership ?? []).length > 0;
      }
      if (!group || !member) return refuse(403, 'not your group');

      // Generate invite_code if group doesn't have one
      let inviteCode = group.invite_code;
      if (!inviteCode) {
        const hex = generateToken(4).toLowerCase();
        inviteCode = `${slugify(group.name)}-${hex}`;
        await supabase
          .from('social_groups')
          .update({ invite_code: inviteCode })
          .eq('group_id', group_id);
      }

      // Count members
      const { count } = await supabase
        .from('group_memberships')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', group_id)
        .eq('status', 'active');

      token = inviteCode;
      snapshot = {
        group_name: group.name,
        member_count: count || 0,
        inviter_name: profile.display_name,
      };
    }

    // Insert share link (retry once on token collision)
    let inserted = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      const { error: insertError } = await supabase
        .from('share_links')
        .insert({
          token,
          type,
          profile_id: profile.profile_id,
          session_id: type === 'session' ? session_id : null,
          group_id: type === 'group_invite' ? group_id : null,
          card_snapshot: snapshot,
          expires_at,
        });

      if (!insertError) {
        inserted = true;
        break;
      }

      // Re-sharing the same group invite refreshes only that group's existing token.
      if (type === 'group_invite' && insertError.code === '23505') {
        const { data: renewed, error: renewError } = await supabase.from('share_links')
          .update({ expires_at, card_snapshot: snapshot })
          .eq('token', token).eq('type', 'group_invite').eq('group_id', group_id).select('token').maybeSingle();
        if (!renewError && renewed) { inserted = true; break; }
        if (renewError) console.error('Group invite renewal failed', renewError.message);
      }

      console.error('Insert error (attempt ' + attempt + '):', insertError);

      // Token collision — regenerate (session only; group uses invite_code)
      if (type === 'session') {
        token = generateToken(10);
      } else {
        return new Response(
          JSON.stringify({ error: 'Failed to create share link' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    if (!inserted) {
      return new Response(
        JSON.stringify({ error: 'Failed to create share link' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const prefix = type === 'session' ? 's' : 'g';
    const url = `${SITE_URL}/${prefix}/${token}`;

    return new Response(
      JSON.stringify({ url, token, expires_at }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error('Unexpected error in create-share-link:', err);
    return new Response(
      JSON.stringify({ error: 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
