import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { readJsonBody, badBodyResponse } from '../_shared/body.ts';
import { cleanLocations } from './locations.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { token, includeFullContent = false } = await readJsonBody(req);
    
    if (!token) {
      return new Response(
        JSON.stringify({ error: 'Token is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Initialize Supabase client with service role key for database operations
    const supabaseAdmin = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    );

    // Check authentication if full content requested
    let authenticatedUserId: string | null = null;
    if (includeFullContent) {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(
          JSON.stringify({ error: 'Authentication required for full content' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Verify user authentication
      const supabaseUser = createClient(
        requireEnv('SUPABASE_URL'),
        Deno.env.get('SUPABASE_ANON_KEY') ?? ''
      );

      const { data: { user }, error: authError } = await supabaseUser.auth.getUser(
        authHeader.replace('Bearer ', '')
      );

      if (authError || !user) {
        return new Response(
          JSON.stringify({ error: 'Invalid authentication' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      authenticatedUserId = user.id;
    }

    console.log('Validating share token. Full content:', includeFullContent);

    // Get the shared report with query data
    const { data: sharedReport, error: shareError } = await supabaseAdmin
      .from('shared_reports')
      .select(`
        id,
        query_id,
        expires_at,
        view_count,
        created_by,
        created_at,
        queries (
          venue,
          query_date,
          advice_text,
          weather_data,
          recommended_locations,
          map_image_url
        )
      `)
      .eq('share_token', token)
      .single();

    if (shareError || !sharedReport) {
      console.error('Share not found:', shareError);
      return new Response(
        JSON.stringify({ error: 'Report not found or has expired' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if expired
    if (sharedReport.expires_at) {
      const expiresAt = new Date(sharedReport.expires_at);
      if (expiresAt < new Date()) {
        console.log('Share link expired');
        return new Response(
          JSON.stringify({ error: 'Share link has expired' }),
          { status: 410, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // 304: the sharer is shown by display name, never by login email.
    const { data: creatorProfile } = await supabaseAdmin
      .from('user_profiles')
      .select('display_name')
      .eq('id', sharedReport.created_by)
      .maybeSingle();
    const creatorName = (creatorProfile?.display_name || '').trim() || 'An angler';

    // 304: atomic increment (was read-then-write).
    const { data: newCount, error: countErr } = await supabaseAdmin
      .rpc('increment_shared_report_view', { p_id: sharedReport.id });
    if (countErr) console.error('view count increment failed:', countErr.message);
    const viewCount = typeof newCount === 'number' ? newCount : (sharedReport.view_count || 0) + 1;

    // Prepare query data
    const queryData = sharedReport.queries as any;
    // 307: rebuilt, never passed through as stored.
    const locations = cleanLocations(queryData.recommended_locations);
    let responseData: any = {
      venue: queryData.venue,
      query_date: queryData.query_date,
      weather_data: queryData.weather_data,
      map_image_url: queryData.map_image_url,
    };

    // Track view and return appropriate content based on authentication
    if (includeFullContent && authenticatedUserId) {
      // Record the view without storing viewer PII (IP / email).
      // Columns `viewer_ip` and `viewer_email` were dropped (security #14).
      await supabaseAdmin
        .from('share_views')
        .insert({
          shared_report_id: sharedReport.id,
        });


      // Return full content
      responseData = {
        ...responseData,
        advice_text: queryData.advice_text,
        recommended_locations: locations,
      };

      console.log('Full content accessed by authenticated user');
    } else {
      // Return preview for non-authenticated users
      responseData = {
        ...responseData,
        advice_text: queryData.advice_text?.substring(0, 200) + '...' || '',
        recommended_locations_count: locations.length,
      };

      console.log('Preview content accessed');
    }

    return new Response(
      JSON.stringify({
        query: responseData,
        shareInfo: {
          created_by: creatorName,
          view_count: viewCount,
          created_at: sharedReport.created_at,
        },
        isPreview: !includeFullContent,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    const badBody = badBodyResponse(error, corsHeaders);
    if (badBody) return badBody;
    const envResp = envErrorResponse(error, corsHeaders);
    if (envResp) return envResp;
    console.error('Error in get-shared-report:', error);
    return new Response(
      JSON.stringify({ error: 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
