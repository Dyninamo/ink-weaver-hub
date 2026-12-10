import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { APP_URL, MAIL_FROM } from "../_shared/site.ts";
import { buildEmailHtml, type ReportData } from "./email_html.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ShareEmailRequest {
  shareTokens: string[];
  recipientEmail: string;
  customMessage?: string;
}

const MAX_TOKENS = 10;
const MAX_MESSAGE_CHARS = 500;
const DAILY_EMAIL_LIMIT = 20;
const FUNCTION_NAME = 'share-via-email';

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      console.error('No authorization header provided');
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Initialize Supabase client
    const supabaseUrl = requireEnv('SUPABASE_URL');
    const supabaseKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get authenticated user
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      console.error('Authentication failed:', authError);
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log('Authenticated user:', user.id);

    // Parse request body
    const body: ShareEmailRequest = await req.json();
    
    if (
      !body.shareTokens || !Array.isArray(body.shareTokens) ||
      body.shareTokens.length === 0 || body.shareTokens.length > MAX_TOKENS ||
      !body.shareTokens.every((t) => typeof t === 'string' && t.length > 0)
    ) {
      console.error('Invalid request: shareTokens missing or out of range');
      return new Response(
        JSON.stringify({ error: `shareTokens must be an array of 1-${MAX_TOKENS} tokens` }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!body.recipientEmail || !EMAIL_RE.test(body.recipientEmail)) {
      console.error('Invalid email address provided');
      return new Response(
        JSON.stringify({ error: 'Invalid recipient email' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log('Fetching report details for', body.shareTokens.length, 'tokens');

    // Fetch report details for all tokens
    const reports: ReportData[] = [];
    for (const shareToken of body.shareTokens) {
      try {
        // Fetch shared report with query details
        const { data: sharedReport, error: shareError } = await supabase
          .from('shared_reports')
          .select(`
            share_token,
            query_id,
            queries (
              user_id,
              venue,
              query_date,
              advice_text,
              weather_data
            )
          `)
          .eq('share_token', shareToken)
          .single();

        if (shareError || !sharedReport) {
          console.error(`Share token ${shareToken} not found:`, shareError);
          continue;
        }

        const query = sharedReport.queries as any;
        // Ownership: only the caller's own reports may be emailed.
        if (!query || query.user_id !== user.id) {
          console.error(`Share token ${shareToken} does not belong to the caller`);
          continue;
        }
        const weatherData = query.weather_data || {};

        reports.push({
          venue: query.venue,
          date: new Date(query.query_date).toLocaleDateString('en-US', { 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
          }),
          weather: {
            temperature: weatherData.temperature || 0,
            windDirection: weatherData.windDirection || 'N',
            windSpeed: weatherData.windSpeed || 0,
          },
          advice: query.advice_text || 'No advice available',
          token: shareToken,
        });

      } catch (error) {
        console.error(`Error processing token ${shareToken}:`, error);
        continue;
      }
    }

    if (reports.length === 0) {
      console.error('No valid reports found for provided tokens');
      return new Response(
        JSON.stringify({ error: 'No valid reports found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log(`Building email with ${reports.length} reports`);

    // Build email HTML. 304: every value is escaped in buildEmailHtml; the link is APP_URL + token.
    const rawMessage = typeof body.customMessage === 'string' && body.customMessage.trim().length > 0
      ? body.customMessage.slice(0, MAX_MESSAGE_CHARS)
      : undefined;
    const emailHtml = buildEmailHtml(reports, APP_URL, rawMessage);

    // Send email via Resend
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) {
      console.error('RESEND_API_KEY not configured');
      return new Response(
        JSON.stringify({ error: 'Email service not configured' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // 304: the daily limit is atomic. The log row is written first and counted after, so parallel
    // calls cannot pass it; a row whose email is not sent is removed again.
    const dayAgo = new Date(Date.now() - 86400000).toISOString();
    const { data: reserved, error: reserveErr } = await supabase
      .from('outbound_email_log')
      .insert({ user_id: user.id, function_name: FUNCTION_NAME, recipient: body.recipientEmail })
      .select('id')
      .single();
    if (reserveErr || !reserved) {
      console.error('outbound_email_log insert failed:', reserveErr);
      return new Response(
        JSON.stringify({ error: 'Internal server error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const release = async () => {
      const { error } = await supabase.from('outbound_email_log').delete().eq('id', reserved.id);
      if (error) console.error('outbound_email_log release failed:', error);
    };
    const { count: sentToday, error: quotaErr } = await supabase
      .from('outbound_email_log')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('function_name', FUNCTION_NAME)
      .gte('sent_at', dayAgo);
    if (quotaErr || (sentToday ?? 0) > DAILY_EMAIL_LIMIT) {
      await release();
      if (quotaErr) console.error('Quota lookup failed:', quotaErr);
      return new Response(
        JSON.stringify({ error: quotaErr ? 'Internal server error' : 'daily limit reached' }),
        { status: quotaErr ? 500 : 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Prompt 300: never log the recipient's address.
    console.log(`Sending share email (${reports.length} reports)`);

    let resendResponse: Response;
    try {
      resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: body.recipientEmail,
        subject: `Fishing Advice Shared With You (${reports.length} ${reports.length === 1 ? 'Report' : 'Reports'})`,
        html: emailHtml,
      }),
      });
    } catch (sendErr) {
      await release();
      throw sendErr;
    }

    if (!resendResponse.ok) {
      await release();
      const errorText = await resendResponse.text();
      console.error('Resend API error:', resendResponse.status, errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to send email' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    const resendData = await resendResponse.json();

    console.log('Email sent successfully:', resendData?.id);

    return new Response(
      JSON.stringify({ 
        success: true,
        message: `Email sent to ${body.recipientEmail}`,
        reportsShared: reports.length,
        emailId: resendData.id 
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    const envResp = envErrorResponse(error, corsHeaders);
    if (envResp) return envResp;
    console.error('Unexpected error in share-via-email function:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
