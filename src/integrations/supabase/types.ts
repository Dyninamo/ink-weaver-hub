export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      _bak_267_rod_index: {
        Row: {
          id: string | null
          rod_index: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          rod_index?: number | null
        }
        Update: {
          id?: string | null
          rod_index?: number | null
        }
        Relationships: []
      }
      _bak_267_species: {
        Row: {
          id: string | null
          species: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          species?: string | null
        }
        Update: {
          id?: string | null
          species?: string | null
        }
        Relationships: []
      }
      _bak_269_home_summaries: {
        Row: {
          blank_confidence: string | null
          blanked: boolean | null
          created_at: string | null
          fish_per_hour: number | null
          id: string | null
          is_private: boolean | null
          satisfaction_score: number | null
          session_date: string | null
          session_hours: number | null
          session_id: string | null
          setup_change_log: Json | null
          setup_changes_count: number | null
          total_fish: number | null
          user_id: string | null
          venue_id: string | null
          weather_periods: Json | null
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blanked?: boolean | null
          created_at?: string | null
          fish_per_hour?: number | null
          id?: string | null
          is_private?: boolean | null
          satisfaction_score?: number | null
          session_date?: string | null
          session_hours?: number | null
          session_id?: string | null
          setup_change_log?: Json | null
          setup_changes_count?: number | null
          total_fish?: number | null
          user_id?: string | null
          venue_id?: string | null
          weather_periods?: Json | null
        }
        Update: {
          blank_confidence?: string | null
          blanked?: boolean | null
          created_at?: string | null
          fish_per_hour?: number | null
          id?: string | null
          is_private?: boolean | null
          satisfaction_score?: number | null
          session_date?: string | null
          session_hours?: number | null
          session_id?: string | null
          setup_change_log?: Json | null
          setup_changes_count?: number | null
          total_fish?: number | null
          user_id?: string | null
          venue_id?: string | null
          weather_periods?: Json | null
        }
        Relationships: []
      }
      _bak_270_summaries: {
        Row: {
          blank_confidence: string | null
          blanked: boolean | null
          created_at: string | null
          fish_per_hour: number | null
          id: string | null
          is_private: boolean | null
          satisfaction_score: number | null
          session_date: string | null
          session_hours: number | null
          session_id: string | null
          setup_change_log: Json | null
          setup_changes_count: number | null
          total_fish: number | null
          user_id: string | null
          venue_id: string | null
          weather_periods: Json | null
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blanked?: boolean | null
          created_at?: string | null
          fish_per_hour?: number | null
          id?: string | null
          is_private?: boolean | null
          satisfaction_score?: number | null
          session_date?: string | null
          session_hours?: number | null
          session_id?: string | null
          setup_change_log?: Json | null
          setup_changes_count?: number | null
          total_fish?: number | null
          user_id?: string | null
          venue_id?: string | null
          weather_periods?: Json | null
        }
        Update: {
          blank_confidence?: string | null
          blanked?: boolean | null
          created_at?: string | null
          fish_per_hour?: number | null
          id?: string | null
          is_private?: boolean | null
          satisfaction_score?: number | null
          session_date?: string | null
          session_hours?: number | null
          session_id?: string | null
          setup_change_log?: Json | null
          setup_changes_count?: number | null
          total_fish?: number | null
          user_id?: string | null
          venue_id?: string | null
          weather_periods?: Json | null
        }
        Relationships: []
      }
      _bak_274_passport_event_times: {
        Row: {
          event_time: string | null
          id: string | null
        }
        ComputedFields: never
        Insert: {
          event_time?: string | null
          id?: string | null
        }
        Update: {
          event_time?: string | null
          id?: string | null
        }
        Relationships: []
      }
      _bak_276_session_owner: {
        Row: {
          edited_at: string | null
          id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          edited_at?: string | null
          id?: string | null
          user_id?: string | null
        }
        Update: {
          edited_at?: string | null
          id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      _bak_276_test_events: {
        Row: {
          blank_confidence: string | null
          blank_reason: string | null
          change_from: Json | null
          change_reason: string | null
          change_to: Json | null
          client_event_id: string | null
          created_at: string | null
          depth_zone: string | null
          dropper_position: string | null
          edited_at: string | null
          event_cloud_pct: number | null
          event_conditions: string | null
          event_pressure: number | null
          event_pressure_trend: string | null
          event_rain_mm: number | null
          event_temp: number | null
          event_time: string | null
          event_type: string | null
          event_wind_dir: string | null
          event_wind_gusts: number | null
          event_wind_speed: number | null
          flies_on_cast: Json | null
          fly_known: boolean | null
          fly_pattern: string | null
          fly_position_unknown: boolean | null
          fly_size: number | null
          got_away_stage: string | null
          gps_accuracy: number | null
          gps_altitude: number | null
          gps_latitude: number | null
          gps_longitude: number | null
          id: string | null
          input_method: string | null
          is_best_fish: boolean | null
          kept_released: string | null
          latitude: number | null
          length_inches: number | null
          line_type: string | null
          longitude: number | null
          measurement_mode: string | null
          notes: string | null
          photo_url: string | null
          quantity: number | null
          retrieve: string | null
          rig: string | null
          rig_position: string | null
          rod_index: number | null
          sensor_compass_deg: number | null
          sensor_light_lux: number | null
          sensor_pressure_hpa: number | null
          session_id: string | null
          size_estimate: string | null
          sort_order: number | null
          species: string | null
          spot: string | null
          style: string | null
          voice_transcript: string | null
          weight_display: string | null
          weight_lb: number | null
          weight_oz: number | null
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blank_reason?: string | null
          change_from?: Json | null
          change_reason?: string | null
          change_to?: Json | null
          client_event_id?: string | null
          created_at?: string | null
          depth_zone?: string | null
          dropper_position?: string | null
          edited_at?: string | null
          event_cloud_pct?: number | null
          event_conditions?: string | null
          event_pressure?: number | null
          event_pressure_trend?: string | null
          event_rain_mm?: number | null
          event_temp?: number | null
          event_time?: string | null
          event_type?: string | null
          event_wind_dir?: string | null
          event_wind_gusts?: number | null
          event_wind_speed?: number | null
          flies_on_cast?: Json | null
          fly_known?: boolean | null
          fly_pattern?: string | null
          fly_position_unknown?: boolean | null
          fly_size?: number | null
          got_away_stage?: string | null
          gps_accuracy?: number | null
          gps_altitude?: number | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string | null
          input_method?: string | null
          is_best_fish?: boolean | null
          kept_released?: string | null
          latitude?: number | null
          length_inches?: number | null
          line_type?: string | null
          longitude?: number | null
          measurement_mode?: string | null
          notes?: string | null
          photo_url?: string | null
          quantity?: number | null
          retrieve?: string | null
          rig?: string | null
          rig_position?: string | null
          rod_index?: number | null
          sensor_compass_deg?: number | null
          sensor_light_lux?: number | null
          sensor_pressure_hpa?: number | null
          session_id?: string | null
          size_estimate?: string | null
          sort_order?: number | null
          species?: string | null
          spot?: string | null
          style?: string | null
          voice_transcript?: string | null
          weight_display?: string | null
          weight_lb?: number | null
          weight_oz?: number | null
        }
        Update: {
          blank_confidence?: string | null
          blank_reason?: string | null
          change_from?: Json | null
          change_reason?: string | null
          change_to?: Json | null
          client_event_id?: string | null
          created_at?: string | null
          depth_zone?: string | null
          dropper_position?: string | null
          edited_at?: string | null
          event_cloud_pct?: number | null
          event_conditions?: string | null
          event_pressure?: number | null
          event_pressure_trend?: string | null
          event_rain_mm?: number | null
          event_temp?: number | null
          event_time?: string | null
          event_type?: string | null
          event_wind_dir?: string | null
          event_wind_gusts?: number | null
          event_wind_speed?: number | null
          flies_on_cast?: Json | null
          fly_known?: boolean | null
          fly_pattern?: string | null
          fly_position_unknown?: boolean | null
          fly_size?: number | null
          got_away_stage?: string | null
          gps_accuracy?: number | null
          gps_altitude?: number | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string | null
          input_method?: string | null
          is_best_fish?: boolean | null
          kept_released?: string | null
          latitude?: number | null
          length_inches?: number | null
          line_type?: string | null
          longitude?: number | null
          measurement_mode?: string | null
          notes?: string | null
          photo_url?: string | null
          quantity?: number | null
          retrieve?: string | null
          rig?: string | null
          rig_position?: string | null
          rod_index?: number | null
          sensor_compass_deg?: number | null
          sensor_light_lux?: number | null
          sensor_pressure_hpa?: number | null
          session_id?: string | null
          size_estimate?: string | null
          sort_order?: number | null
          species?: string | null
          spot?: string | null
          style?: string | null
          voice_transcript?: string | null
          weight_display?: string | null
          weight_lb?: number | null
          weight_oz?: number | null
        }
        Relationships: []
      }
      _bak_276_test_sessions: {
        Row: {
          angler_location: string | null
          angler_name: string | null
          area: string | null
          beat: string | null
          created_at: string | null
          dropper_count: number | null
          duration_minutes: number | null
          edited_at: string | null
          end_latitude: number | null
          end_longitude: number | null
          end_time: string | null
          fishing_type: string | null
          fishing_type_raw: string | null
          gps_altitude: number | null
          gps_start_lat: number | null
          gps_start_lon: number | null
          id: string | null
          is_active: boolean | null
          keep_limit: number | null
          latitude: number | null
          leader_id: number | null
          leader_length_ft: number | null
          leader_material: string | null
          leader_strength_lb: number | null
          line_profile: string | null
          longitude: number | null
          notes: string | null
          plan: string | null
          rod_length_ft: number | null
          rod_weight: number | null
          rods: number | null
          satisfaction_score: number | null
          session_date: string | null
          size_mode: string | null
          size_units: string | null
          source: string | null
          source_id: string | null
          spot_name: string | null
          start_time: string | null
          submission_due: string | null
          submission_status: string | null
          tippet_length_ft: number | null
          tippet_strength: number | null
          tippet_unit: string | null
          updated_at: string | null
          user_id: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string | null
          weather_conditions: string | null
          weather_log: Json | null
          weather_pressure: number | null
          weather_temp: number | null
          weather_wind_dir: string | null
          weather_wind_speed: number | null
          would_return: boolean | null
        }
        ComputedFields: never
        Insert: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          created_at?: string | null
          dropper_count?: number | null
          duration_minutes?: number | null
          edited_at?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          end_time?: string | null
          fishing_type?: string | null
          fishing_type_raw?: string | null
          gps_altitude?: number | null
          gps_start_lat?: number | null
          gps_start_lon?: number | null
          id?: string | null
          is_active?: boolean | null
          keep_limit?: number | null
          latitude?: number | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_profile?: string | null
          longitude?: number | null
          notes?: string | null
          plan?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          rods?: number | null
          satisfaction_score?: number | null
          session_date?: string | null
          size_mode?: string | null
          size_units?: string | null
          source?: string | null
          source_id?: string | null
          spot_name?: string | null
          start_time?: string | null
          submission_due?: string | null
          submission_status?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
          updated_at?: string | null
          user_id?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string | null
          weather_conditions?: string | null
          weather_log?: Json | null
          weather_pressure?: number | null
          weather_temp?: number | null
          weather_wind_dir?: string | null
          weather_wind_speed?: number | null
          would_return?: boolean | null
        }
        Update: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          created_at?: string | null
          dropper_count?: number | null
          duration_minutes?: number | null
          edited_at?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          end_time?: string | null
          fishing_type?: string | null
          fishing_type_raw?: string | null
          gps_altitude?: number | null
          gps_start_lat?: number | null
          gps_start_lon?: number | null
          id?: string | null
          is_active?: boolean | null
          keep_limit?: number | null
          latitude?: number | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_profile?: string | null
          longitude?: number | null
          notes?: string | null
          plan?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          rods?: number | null
          satisfaction_score?: number | null
          session_date?: string | null
          size_mode?: string | null
          size_units?: string | null
          source?: string | null
          source_id?: string | null
          spot_name?: string | null
          start_time?: string | null
          submission_due?: string | null
          submission_status?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
          updated_at?: string | null
          user_id?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string | null
          weather_conditions?: string | null
          weather_log?: Json | null
          weather_pressure?: number | null
          weather_temp?: number | null
          weather_wind_dir?: string | null
          weather_wind_speed?: number | null
          would_return?: boolean | null
        }
        Relationships: []
      }
      _bak_277_bain_sessions: {
        Row: {
          edited_at: string | null
          id: string | null
          venue_id: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          edited_at?: string | null
          id?: string | null
          venue_id?: string | null
          venue_name?: string | null
        }
        Update: {
          edited_at?: string | null
          id?: string | null
          venue_id?: string | null
          venue_name?: string | null
        }
        Relationships: []
      }
      _bak_279_ids: {
        Row: {
          id: string
          keep: boolean
        }
        ComputedFields: never
        Insert: {
          id: string
          keep: boolean
        }
        Update: {
          id?: string
          keep?: boolean
        }
        Relationships: []
      }
      _bak_279_session_events: {
        Row: {
          blank_confidence: string | null
          blank_reason: string | null
          change_from: Json | null
          change_reason: string | null
          change_to: Json | null
          client_event_id: string | null
          created_at: string | null
          depth_zone: string | null
          dropper_position: string | null
          edited_at: string | null
          event_cloud_pct: number | null
          event_conditions: string | null
          event_pressure: number | null
          event_pressure_trend: string | null
          event_rain_mm: number | null
          event_temp: number | null
          event_time: string | null
          event_type: string | null
          event_wind_dir: string | null
          event_wind_gusts: number | null
          event_wind_speed: number | null
          flies_on_cast: Json | null
          fly_known: boolean | null
          fly_pattern: string | null
          fly_position_unknown: boolean | null
          fly_size: number | null
          got_away_stage: string | null
          gps_accuracy: number | null
          gps_altitude: number | null
          gps_latitude: number | null
          gps_longitude: number | null
          id: string | null
          input_method: string | null
          is_best_fish: boolean | null
          kept_released: string | null
          latitude: number | null
          length_inches: number | null
          line_type: string | null
          longitude: number | null
          measurement_mode: string | null
          notes: string | null
          photo_url: string | null
          quantity: number | null
          retrieve: string | null
          rig: string | null
          rig_position: string | null
          rod_index: number | null
          sensor_compass_deg: number | null
          sensor_light_lux: number | null
          sensor_pressure_hpa: number | null
          session_id: string | null
          size_estimate: string | null
          sort_order: number | null
          species: string | null
          spot: string | null
          style: string | null
          voice_transcript: string | null
          weight_display: string | null
          weight_lb: number | null
          weight_oz: number | null
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blank_reason?: string | null
          change_from?: Json | null
          change_reason?: string | null
          change_to?: Json | null
          client_event_id?: string | null
          created_at?: string | null
          depth_zone?: string | null
          dropper_position?: string | null
          edited_at?: string | null
          event_cloud_pct?: number | null
          event_conditions?: string | null
          event_pressure?: number | null
          event_pressure_trend?: string | null
          event_rain_mm?: number | null
          event_temp?: number | null
          event_time?: string | null
          event_type?: string | null
          event_wind_dir?: string | null
          event_wind_gusts?: number | null
          event_wind_speed?: number | null
          flies_on_cast?: Json | null
          fly_known?: boolean | null
          fly_pattern?: string | null
          fly_position_unknown?: boolean | null
          fly_size?: number | null
          got_away_stage?: string | null
          gps_accuracy?: number | null
          gps_altitude?: number | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string | null
          input_method?: string | null
          is_best_fish?: boolean | null
          kept_released?: string | null
          latitude?: number | null
          length_inches?: number | null
          line_type?: string | null
          longitude?: number | null
          measurement_mode?: string | null
          notes?: string | null
          photo_url?: string | null
          quantity?: number | null
          retrieve?: string | null
          rig?: string | null
          rig_position?: string | null
          rod_index?: number | null
          sensor_compass_deg?: number | null
          sensor_light_lux?: number | null
          sensor_pressure_hpa?: number | null
          session_id?: string | null
          size_estimate?: string | null
          sort_order?: number | null
          species?: string | null
          spot?: string | null
          style?: string | null
          voice_transcript?: string | null
          weight_display?: string | null
          weight_lb?: number | null
          weight_oz?: number | null
        }
        Update: {
          blank_confidence?: string | null
          blank_reason?: string | null
          change_from?: Json | null
          change_reason?: string | null
          change_to?: Json | null
          client_event_id?: string | null
          created_at?: string | null
          depth_zone?: string | null
          dropper_position?: string | null
          edited_at?: string | null
          event_cloud_pct?: number | null
          event_conditions?: string | null
          event_pressure?: number | null
          event_pressure_trend?: string | null
          event_rain_mm?: number | null
          event_temp?: number | null
          event_time?: string | null
          event_type?: string | null
          event_wind_dir?: string | null
          event_wind_gusts?: number | null
          event_wind_speed?: number | null
          flies_on_cast?: Json | null
          fly_known?: boolean | null
          fly_pattern?: string | null
          fly_position_unknown?: boolean | null
          fly_size?: number | null
          got_away_stage?: string | null
          gps_accuracy?: number | null
          gps_altitude?: number | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string | null
          input_method?: string | null
          is_best_fish?: boolean | null
          kept_released?: string | null
          latitude?: number | null
          length_inches?: number | null
          line_type?: string | null
          longitude?: number | null
          measurement_mode?: string | null
          notes?: string | null
          photo_url?: string | null
          quantity?: number | null
          retrieve?: string | null
          rig?: string | null
          rig_position?: string | null
          rod_index?: number | null
          sensor_compass_deg?: number | null
          sensor_light_lux?: number | null
          sensor_pressure_hpa?: number | null
          session_id?: string | null
          size_estimate?: string | null
          sort_order?: number | null
          species?: string | null
          spot?: string | null
          style?: string | null
          voice_transcript?: string | null
          weight_display?: string | null
          weight_lb?: number | null
          weight_oz?: number | null
        }
        Relationships: []
      }
      _bak_279_session_summaries: {
        Row: {
          blank_confidence: string | null
          blanked: boolean | null
          created_at: string | null
          fish_per_hour: number | null
          id: string | null
          is_private: boolean | null
          satisfaction_score: number | null
          session_date: string | null
          session_hours: number | null
          session_id: string | null
          setup_change_log: Json | null
          setup_changes_count: number | null
          total_fish: number | null
          user_id: string | null
          venue_id: string | null
          weather_periods: Json | null
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blanked?: boolean | null
          created_at?: string | null
          fish_per_hour?: number | null
          id?: string | null
          is_private?: boolean | null
          satisfaction_score?: number | null
          session_date?: string | null
          session_hours?: number | null
          session_id?: string | null
          setup_change_log?: Json | null
          setup_changes_count?: number | null
          total_fish?: number | null
          user_id?: string | null
          venue_id?: string | null
          weather_periods?: Json | null
        }
        Update: {
          blank_confidence?: string | null
          blanked?: boolean | null
          created_at?: string | null
          fish_per_hour?: number | null
          id?: string | null
          is_private?: boolean | null
          satisfaction_score?: number | null
          session_date?: string | null
          session_hours?: number | null
          session_id?: string | null
          setup_change_log?: Json | null
          setup_changes_count?: number | null
          total_fish?: number | null
          user_id?: string | null
          venue_id?: string | null
          weather_periods?: Json | null
        }
        Relationships: []
      }
      _bak_279_session_trails: {
        Row: {
          accuracy: number | null
          altitude: number | null
          compass_deg: number | null
          id: string | null
          latitude: number | null
          light_lux: number | null
          longitude: number | null
          pressure_hpa: number | null
          session_id: string | null
          sort_order: number | null
          timestamp: string | null
        }
        ComputedFields: never
        Insert: {
          accuracy?: number | null
          altitude?: number | null
          compass_deg?: number | null
          id?: string | null
          latitude?: number | null
          light_lux?: number | null
          longitude?: number | null
          pressure_hpa?: number | null
          session_id?: string | null
          sort_order?: number | null
          timestamp?: string | null
        }
        Update: {
          accuracy?: number | null
          altitude?: number | null
          compass_deg?: number | null
          id?: string | null
          latitude?: number | null
          light_lux?: number | null
          longitude?: number | null
          pressure_hpa?: number | null
          session_id?: string | null
          sort_order?: number | null
          timestamp?: string | null
        }
        Relationships: []
      }
      _bak_279_sessions: {
        Row: {
          angler_location: string | null
          angler_name: string | null
          area: string | null
          beat: string | null
          created_at: string | null
          dropper_count: number | null
          duration_minutes: number | null
          edited_at: string | null
          end_latitude: number | null
          end_longitude: number | null
          end_time: string | null
          fishing_type: string | null
          fishing_type_raw: string | null
          gps_altitude: number | null
          gps_start_lat: number | null
          gps_start_lon: number | null
          id: string | null
          is_active: boolean | null
          keep_limit: number | null
          latitude: number | null
          leader_id: number | null
          leader_length_ft: number | null
          leader_material: string | null
          leader_strength_lb: number | null
          line_profile: string | null
          longitude: number | null
          notes: string | null
          plan: string | null
          rod_length_ft: number | null
          rod_weight: number | null
          rods: number | null
          satisfaction_score: number | null
          session_date: string | null
          size_mode: string | null
          size_units: string | null
          source: string | null
          source_id: string | null
          spot_name: string | null
          start_time: string | null
          submission_due: string | null
          submission_status: string | null
          tippet_length_ft: number | null
          tippet_strength: number | null
          tippet_unit: string | null
          updated_at: string | null
          user_id: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string | null
          weather_conditions: string | null
          weather_log: Json | null
          weather_pressure: number | null
          weather_temp: number | null
          weather_wind_dir: string | null
          weather_wind_speed: number | null
          would_return: boolean | null
        }
        ComputedFields: never
        Insert: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          created_at?: string | null
          dropper_count?: number | null
          duration_minutes?: number | null
          edited_at?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          end_time?: string | null
          fishing_type?: string | null
          fishing_type_raw?: string | null
          gps_altitude?: number | null
          gps_start_lat?: number | null
          gps_start_lon?: number | null
          id?: string | null
          is_active?: boolean | null
          keep_limit?: number | null
          latitude?: number | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_profile?: string | null
          longitude?: number | null
          notes?: string | null
          plan?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          rods?: number | null
          satisfaction_score?: number | null
          session_date?: string | null
          size_mode?: string | null
          size_units?: string | null
          source?: string | null
          source_id?: string | null
          spot_name?: string | null
          start_time?: string | null
          submission_due?: string | null
          submission_status?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
          updated_at?: string | null
          user_id?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string | null
          weather_conditions?: string | null
          weather_log?: Json | null
          weather_pressure?: number | null
          weather_temp?: number | null
          weather_wind_dir?: string | null
          weather_wind_speed?: number | null
          would_return?: boolean | null
        }
        Update: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          created_at?: string | null
          dropper_count?: number | null
          duration_minutes?: number | null
          edited_at?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          end_time?: string | null
          fishing_type?: string | null
          fishing_type_raw?: string | null
          gps_altitude?: number | null
          gps_start_lat?: number | null
          gps_start_lon?: number | null
          id?: string | null
          is_active?: boolean | null
          keep_limit?: number | null
          latitude?: number | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_profile?: string | null
          longitude?: number | null
          notes?: string | null
          plan?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          rods?: number | null
          satisfaction_score?: number | null
          session_date?: string | null
          size_mode?: string | null
          size_units?: string | null
          source?: string | null
          source_id?: string | null
          spot_name?: string | null
          start_time?: string | null
          submission_due?: string | null
          submission_status?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
          updated_at?: string | null
          user_id?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string | null
          weather_conditions?: string | null
          weather_log?: Json | null
          weather_pressure?: number | null
          weather_temp?: number | null
          weather_wind_dir?: string | null
          weather_wind_speed?: number | null
          would_return?: boolean | null
        }
        Relationships: []
      }
      _bak_279_venue_stats: {
        Row: {
          diary_date_range: string | null
          mean_catch_rate: number | null
          mean_fish_per_hour: number | null
          report_date_range: string | null
          total_anglers: number | null
          total_diary_sessions: number | null
          total_reports: number | null
          total_sessions: number | null
          updated_at: string | null
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          diary_date_range?: string | null
          mean_catch_rate?: number | null
          mean_fish_per_hour?: number | null
          report_date_range?: string | null
          total_anglers?: number | null
          total_diary_sessions?: number | null
          total_reports?: number | null
          total_sessions?: number | null
          updated_at?: string | null
          venue_id?: string | null
        }
        Update: {
          diary_date_range?: string | null
          mean_catch_rate?: number | null
          mean_fish_per_hour?: number | null
          report_date_range?: string | null
          total_anglers?: number | null
          total_diary_sessions?: number | null
          total_reports?: number | null
          total_sessions?: number | null
          updated_at?: string | null
          venue_id?: string | null
        }
        Relationships: []
      }
      _bak_285_passport_sessions: {
        Row: {
          id: string | null
          is_active: boolean | null
          latitude: number | null
          longitude: number | null
          submission_status: string | null
          weather_log: Json | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          is_active?: boolean | null
          latitude?: number | null
          longitude?: number | null
          submission_status?: string | null
          weather_log?: Json | null
        }
        Update: {
          id?: string | null
          is_active?: boolean | null
          latitude?: number | null
          longitude?: number | null
          submission_status?: string | null
          weather_log?: Json | null
        }
        Relationships: []
      }
      advice_tactical_plans: {
        Row: {
          flies: string
          label: string
          rig: string
          season: string
          slot: number
          water_kind: string
          where_text: string
          why: string
        }
        ComputedFields: never
        Insert: {
          flies: string
          label: string
          rig: string
          season: string
          slot: number
          water_kind: string
          where_text: string
          why: string
        }
        Update: {
          flies?: string
          label?: string
          rig?: string
          season?: string
          slot?: number
          water_kind?: string
          where_text?: string
          why?: string
        }
        Relationships: []
      }
      ai_usage_daily: {
        Row: {
          calls: number
          day: string
          function_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day?: string
          function_name: string
          user_id: string
        }
        Update: {
          calls?: number
          day?: string
          function_name?: string
          user_id?: string
        }
        Relationships: []
      }
      angler_lines: {
        Row: {
          created_at: string
          id: string
          line_catalogue_id: number | null
          line_profile: string | null
          name: string
          retired_at: string | null
          rod_length_ft: number | null
          rod_weight: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_catalogue_id?: number | null
          line_profile?: string | null
          name: string
          retired_at?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          line_catalogue_id?: number | null
          line_profile?: string | null
          name?: string
          retired_at?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "angler_lines_line_catalogue_id_fkey"
            columns: ["line_catalogue_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      angler_profiles: {
        Row: {
          angler_location: string | null
          angler_name: string
          avg_catch: number | null
          catch_rate: number | null
          created_at: string | null
          first_session: string | null
          id: string
          last_session: string | null
          source: string | null
          total_fish: number | null
          total_trips: number | null
          updated_at: string | null
          user_id: string | null
          venues_fished: number | null
          weight_calculated_at: string | null
        }
        ComputedFields: never
        Insert: {
          angler_location?: string | null
          angler_name: string
          avg_catch?: number | null
          catch_rate?: number | null
          created_at?: string | null
          first_session?: string | null
          id: string
          last_session?: string | null
          source?: string | null
          total_fish?: number | null
          total_trips?: number | null
          updated_at?: string | null
          user_id?: string | null
          venues_fished?: number | null
          weight_calculated_at?: string | null
        }
        Update: {
          angler_location?: string | null
          angler_name?: string
          avg_catch?: number | null
          catch_rate?: number | null
          created_at?: string | null
          first_session?: string | null
          id?: string
          last_session?: string | null
          source?: string | null
          total_fish?: number | null
          total_trips?: number | null
          updated_at?: string | null
          user_id?: string | null
          venues_fished?: number | null
          weight_calculated_at?: string | null
        }
        Relationships: []
      }
      angler_rigs: {
        Row: {
          created_at: string
          fly_count: number
          id: string
          last_flies: Json | null
          last_flies_at: string | null
          last_used_at: string | null
          leader_id: number | null
          leader_length_ft: number | null
          leader_material: string | null
          leader_strength_lb: number | null
          line_id: string
          name: string
          retired_at: string | null
          style: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fly_count?: number
          id?: string
          last_flies?: Json | null
          last_flies_at?: string | null
          last_used_at?: string | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_id: string
          name: string
          retired_at?: string | null
          style?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          fly_count?: number
          id?: string
          last_flies?: Json | null
          last_flies_at?: string | null
          last_used_at?: string | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_id?: string
          name?: string
          retired_at?: string | null
          style?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "angler_rigs_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "angler_rigs_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "angler_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      angler_type_weights: {
        Row: {
          angler_id: string
          avg_catch: number | null
          catch_rate: number | null
          fishing_type: string
          id: string
          skill_weight: number | null
          trips: number | null
        }
        ComputedFields: never
        Insert: {
          angler_id: string
          avg_catch?: number | null
          catch_rate?: number | null
          fishing_type: string
          id: string
          skill_weight?: number | null
          trips?: number | null
        }
        Update: {
          angler_id?: string
          avg_catch?: number | null
          catch_rate?: number | null
          fishing_type?: string
          id?: string
          skill_weight?: number | null
          trips?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "angler_type_weights_angler_id_fkey"
            columns: ["angler_id"]
            isOneToOne: false
            referencedRelation: "angler_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      angler_venue_stats: {
        Row: {
          catch_rate: number | null
          fish_per_hour: number | null
          general_ability: number | null
          id: string
          last_session_date: string | null
          technique_stats: NonNullable<Json>
          total_fish: number
          total_hours: number
          total_sessions: number
          updated_at: string
          user_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          catch_rate?: number | null
          fish_per_hour?: number | null
          general_ability?: number | null
          id?: string
          last_session_date?: string | null
          technique_stats?: NonNullable<Json>
          total_fish?: number
          total_hours?: number
          total_sessions?: number
          updated_at?: string
          user_id: string
          venue_id: string
        }
        Update: {
          catch_rate?: number | null
          fish_per_hour?: number | null
          general_ability?: number | null
          id?: string
          last_session_date?: string | null
          technique_stats?: NonNullable<Json>
          total_fish?: number
          total_hours?: number
          total_sessions?: number
          updated_at?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: []
      }
      app_events: {
        Row: {
          app_version: string | null
          client_time: string
          event_type: string
          id: number
          payload: Json | null
          route: string | null
          server_time: string
          session_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          client_time: string
          event_type: string
          id?: number
          payload?: Json | null
          route?: string | null
          server_time?: string
          session_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          client_time?: string
          event_type?: string
          id?: number
          payload?: Json | null
          route?: string | null
          server_time?: string
          session_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      basic_advice: {
        Row: {
          advice_text: string
          avg_precip_mm: number | null
          avg_temp: number | null
          avg_wind_mph: number | null
          created_at: string | null
          expected_rod_average: number | null
          flies_ranked: Json | null
          id: string
          latest_similar: Json | null
          methods_ranked: Json | null
          report_count: number | null
          rod_average_range: string | null
          season: string
          spots_ranked: Json | null
          temp_label: string | null
          temp_range_max: number | null
          temp_range_min: number | null
          updated_at: string | null
          venue: string
          weather_category: string
        }
        ComputedFields: never
        Insert: {
          advice_text: string
          avg_precip_mm?: number | null
          avg_temp?: number | null
          avg_wind_mph?: number | null
          created_at?: string | null
          expected_rod_average?: number | null
          flies_ranked?: Json | null
          id?: string
          latest_similar?: Json | null
          methods_ranked?: Json | null
          report_count?: number | null
          rod_average_range?: string | null
          season: string
          spots_ranked?: Json | null
          temp_label?: string | null
          temp_range_max?: number | null
          temp_range_min?: number | null
          updated_at?: string | null
          venue: string
          weather_category: string
        }
        Update: {
          advice_text?: string
          avg_precip_mm?: number | null
          avg_temp?: number | null
          avg_wind_mph?: number | null
          created_at?: string | null
          expected_rod_average?: number | null
          flies_ranked?: Json | null
          id?: string
          latest_similar?: Json | null
          methods_ranked?: Json | null
          report_count?: number | null
          rod_average_range?: string | null
          season?: string
          spots_ranked?: Json | null
          temp_label?: string | null
          temp_range_max?: number | null
          temp_range_min?: number | null
          updated_at?: string | null
          venue?: string
          weather_category?: string
        }
        Relationships: []
      }
      card_reactions: {
        Row: {
          card_id: string | null
          created_at: string
          emoji: string
          profile_id: string
          reaction_id: string
          reply_id: string | null
        }
        ComputedFields: never
        Insert: {
          card_id?: string | null
          created_at?: string
          emoji: string
          profile_id: string
          reaction_id?: string
          reply_id?: string | null
        }
        Update: {
          card_id?: string | null
          created_at?: string
          emoji?: string
          profile_id?: string
          reaction_id?: string
          reply_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "card_reactions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "social_cards"
            referencedColumns: ["card_id"]
          },
          {
            foreignKeyName: "card_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "card_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "card_reactions_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "card_replies"
            referencedColumns: ["reply_id"]
          },
        ]
      }
      card_replies: {
        Row: {
          body: string
          card_id: string
          created_at: string
          is_deleted: boolean
          parent_reply_id: string | null
          profile_id: string
          reply_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          card_id: string
          created_at?: string
          is_deleted?: boolean
          parent_reply_id?: string | null
          profile_id: string
          reply_id?: string
          updated_at?: string
        }
        Update: {
          body?: string
          card_id?: string
          created_at?: string
          is_deleted?: boolean
          parent_reply_id?: string | null
          profile_id?: string
          reply_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_replies_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "social_cards"
            referencedColumns: ["card_id"]
          },
          {
            foreignKeyName: "card_replies_parent_reply_id_fkey"
            columns: ["parent_reply_id"]
            isOneToOne: false
            referencedRelation: "card_replies"
            referencedColumns: ["reply_id"]
          },
          {
            foreignKeyName: "card_replies_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "card_replies_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      catch_return_fish: {
        Row: {
          event_time: string | null
          fly_pattern: string | null
          id: string
          line_type: string | null
          return_id: string
          sort_order: number
          species: string | null
          style: string | null
        }
        ComputedFields: never
        Insert: {
          event_time?: string | null
          fly_pattern?: string | null
          id: string
          line_type?: string | null
          return_id: string
          sort_order?: number
          species?: string | null
          style?: string | null
        }
        Update: {
          event_time?: string | null
          fly_pattern?: string | null
          id?: string
          line_type?: string | null
          return_id?: string
          sort_order?: number
          species?: string | null
          style?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catch_return_fish_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "catch_returns"
            referencedColumns: ["id"]
          },
        ]
      }
      catch_returns: {
        Row: {
          angler_location: string | null
          angler_name: string | null
          area: string | null
          beat: string | null
          blank_event_id: string | null
          blank_fly_pattern: string | null
          blank_line_type: string | null
          blank_style: string | null
          created_at: string | null
          fishing_type_raw: string | null
          id: string
          notes: string | null
          outcome: string | null
          rods: number | null
          session_date: string | null
          source_id: string
          updated_at: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string | null
          weather_conditions: string | null
        }
        ComputedFields: never
        Insert: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          blank_event_id?: string | null
          blank_fly_pattern?: string | null
          blank_line_type?: string | null
          blank_style?: string | null
          created_at?: string | null
          fishing_type_raw?: string | null
          id: string
          notes?: string | null
          outcome?: string | null
          rods?: number | null
          session_date?: string | null
          source_id: string
          updated_at?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string | null
          weather_conditions?: string | null
        }
        Update: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          blank_event_id?: string | null
          blank_fly_pattern?: string | null
          blank_line_type?: string | null
          blank_style?: string | null
          created_at?: string | null
          fishing_type_raw?: string | null
          id?: string
          notes?: string | null
          outcome?: string | null
          rods?: number | null
          session_date?: string | null
          source_id?: string
          updated_at?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string | null
          weather_conditions?: string | null
        }
        Relationships: []
      }
      colours: {
        Row: {
          colour: string | null
          created_at: string | null
          id: number
          mentions_in_671_reports: string | null
          your_notes: string | null
        }
        ComputedFields: never
        Insert: {
          colour?: string | null
          created_at?: string | null
          id?: number
          mentions_in_671_reports?: string | null
          your_notes?: string | null
        }
        Update: {
          colour?: string | null
          created_at?: string | null
          id?: number
          mentions_in_671_reports?: string | null
          your_notes?: string | null
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          notes: string | null
          reason: string
          report_id: string
          reporter_profile_id: string
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          notes?: string | null
          reason: string
          report_id?: string
          reporter_profile_id: string
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          notes?: string | null
          reason?: string
          report_id?: string
          reporter_profile_id?: string
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_reporter_profile_id_fkey"
            columns: ["reporter_profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "content_reports_reporter_profile_id_fkey"
            columns: ["reporter_profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      counties: {
        Row: {
          country: string
          county_id: number
          county_name: string
          region_id: number
        }
        ComputedFields: never
        Insert: {
          country: string
          county_id: number
          county_name: string
          region_id: number
        }
        Update: {
          country?: string
          county_id?: number
          county_name?: string
          region_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "counties_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["region_id"]
          },
        ]
      }
      depths: {
        Row: {
          created_at: string | null
          depth: string | null
          id: number
          mentions_in_671_reports: string | null
          your_notes: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          depth?: string | null
          id?: number
          mentions_in_671_reports?: string | null
          your_notes?: string | null
        }
        Update: {
          created_at?: string | null
          depth?: string | null
          id?: number
          mentions_in_671_reports?: string | null
          your_notes?: string | null
        }
        Relationships: []
      }
      diary_tombstones: {
        Row: {
          deleted_at: string
          id: string
          kind: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          id: string
          kind: string
          session_id: string
          user_id: string
        }
        Update: {
          deleted_at?: string
          id?: string
          kind?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      fish_species_game: {
        Row: {
          fish_type_id: number
          species_id: number
          species_name: string
        }
        ComputedFields: never
        Insert: {
          fish_type_id: number
          species_id: number
          species_name: string
        }
        Update: {
          fish_type_id?: number
          species_id?: number
          species_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "fish_species_game_fish_type_id_fkey"
            columns: ["fish_type_id"]
            isOneToOne: false
            referencedRelation: "fish_types"
            referencedColumns: ["fish_type_id"]
          },
        ]
      }
      fish_types: {
        Row: {
          fish_type: string
          fish_type_id: number
        }
        ComputedFields: never
        Insert: {
          fish_type: string
          fish_type_id: number
        }
        Update: {
          fish_type?: string
          fish_type_id?: number
        }
        Relationships: []
      }
      fish_witnesses: {
        Row: {
          fish_id: string
          profile_id: string
          witness_id: string
          witnessed_at: string
        }
        ComputedFields: never
        Insert: {
          fish_id: string
          profile_id: string
          witness_id?: string
          witnessed_at?: string
        }
        Update: {
          fish_id?: string
          profile_id?: string
          witness_id?: string
          witnessed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fish_witnesses_fish_id_fkey"
            columns: ["fish_id"]
            isOneToOne: false
            referencedRelation: "notable_fish"
            referencedColumns: ["fish_id"]
          },
          {
            foreignKeyName: "fish_witnesses_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "fish_witnesses_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      fishery_groups: {
        Row: {
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      fishery_managers: {
        Row: {
          accepted_at: string | null
          created_at: string
          id: string
          invited_at: string
          invited_by: string | null
          role: string
          scope_id: string
          scope_type: string
          status: string
          tier: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invited_at?: string
          invited_by?: string | null
          role?: string
          scope_id: string
          scope_type: string
          status?: string
          tier?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invited_at?: string
          invited_by?: string | null
          role?: string
          scope_id?: string
          scope_type?: string
          status?: string
          tier?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fishing_sessions: {
        Row: {
          angler_location: string | null
          angler_name: string | null
          area: string | null
          beat: string | null
          created_at: string | null
          dropper_count: number | null
          duration_minutes: number | null
          edited_at: string | null
          end_latitude: number | null
          end_longitude: number | null
          end_time: string | null
          fishing_type: string | null
          fishing_type_raw: string | null
          gps_altitude: number | null
          gps_start_lat: number | null
          gps_start_lon: number | null
          id: string
          is_active: boolean | null
          keep_limit: number | null
          latitude: number | null
          leader_id: number | null
          leader_length_ft: number | null
          leader_material: string | null
          leader_strength_lb: number | null
          line_profile: string | null
          longitude: number | null
          notes: string | null
          plan: string | null
          rod_length_ft: number | null
          rod_weight: number | null
          rods: number | null
          satisfaction_score: number | null
          session_date: string
          size_mode: string | null
          size_units: string | null
          source: string | null
          source_id: string | null
          spot_name: string | null
          start_time: string | null
          submission_due: string | null
          submission_status: string | null
          tippet_length_ft: number | null
          tippet_strength: number | null
          tippet_unit: string | null
          updated_at: string | null
          user_id: string | null
          venue_id: string | null
          venue_name: string
          venue_type: string | null
          weather_conditions: string | null
          weather_log: Json | null
          weather_pressure: number | null
          weather_temp: number | null
          weather_wind_dir: string | null
          weather_wind_speed: number | null
          would_return: boolean | null
        }
        ComputedFields: never
        Insert: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          created_at?: string | null
          dropper_count?: number | null
          duration_minutes?: number | null
          edited_at?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          end_time?: string | null
          fishing_type?: string | null
          fishing_type_raw?: string | null
          gps_altitude?: number | null
          gps_start_lat?: number | null
          gps_start_lon?: number | null
          id?: string
          is_active?: boolean | null
          keep_limit?: number | null
          latitude?: number | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_profile?: string | null
          longitude?: number | null
          notes?: string | null
          plan?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          rods?: number | null
          satisfaction_score?: number | null
          session_date: string
          size_mode?: string | null
          size_units?: string | null
          source?: string | null
          source_id?: string | null
          spot_name?: string | null
          start_time?: string | null
          submission_due?: string | null
          submission_status?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
          updated_at?: string | null
          user_id?: string | null
          venue_id?: string | null
          venue_name: string
          venue_type?: string | null
          weather_conditions?: string | null
          weather_log?: Json | null
          weather_pressure?: number | null
          weather_temp?: number | null
          weather_wind_dir?: string | null
          weather_wind_speed?: number | null
          would_return?: boolean | null
        }
        Update: {
          angler_location?: string | null
          angler_name?: string | null
          area?: string | null
          beat?: string | null
          created_at?: string | null
          dropper_count?: number | null
          duration_minutes?: number | null
          edited_at?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          end_time?: string | null
          fishing_type?: string | null
          fishing_type_raw?: string | null
          gps_altitude?: number | null
          gps_start_lat?: number | null
          gps_start_lon?: number | null
          id?: string
          is_active?: boolean | null
          keep_limit?: number | null
          latitude?: number | null
          leader_id?: number | null
          leader_length_ft?: number | null
          leader_material?: string | null
          leader_strength_lb?: number | null
          line_profile?: string | null
          longitude?: number | null
          notes?: string | null
          plan?: string | null
          rod_length_ft?: number | null
          rod_weight?: number | null
          rods?: number | null
          satisfaction_score?: number | null
          session_date?: string
          size_mode?: string | null
          size_units?: string | null
          source?: string | null
          source_id?: string | null
          spot_name?: string | null
          start_time?: string | null
          submission_due?: string | null
          submission_status?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
          updated_at?: string | null
          user_id?: string | null
          venue_id?: string | null
          venue_name?: string
          venue_type?: string | null
          weather_conditions?: string | null
          weather_log?: Json | null
          weather_pressure?: number | null
          weather_temp?: number | null
          weather_wind_dir?: string | null
          weather_wind_speed?: number | null
          would_return?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "fishing_sessions_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "leaders"
            referencedColumns: ["id"]
          },
        ]
      }
      flies: {
        Row: {
          accents: Json | null
          aliases: Json | null
          box_location: string | null
          category: string
          colours: Json | null
          confidence_rating: number | null
          family: string | null
          hook_size_max: number | null
          hook_size_min: number | null
          hook_styles: Json | null
          id: number
          imitation: string | null
          materials_summary: string | null
          name: string
          original_count: number | null
          season_notes: string | null
          sub_category: string | null
          tactics_notes: string | null
          tier_families: Json | null
          tiers: Json | null
          weights: Json | null
        }
        ComputedFields: never
        Insert: {
          accents?: Json | null
          aliases?: Json | null
          box_location?: string | null
          category: string
          colours?: Json | null
          confidence_rating?: number | null
          family?: string | null
          hook_size_max?: number | null
          hook_size_min?: number | null
          hook_styles?: Json | null
          id: number
          imitation?: string | null
          materials_summary?: string | null
          name: string
          original_count?: number | null
          season_notes?: string | null
          sub_category?: string | null
          tactics_notes?: string | null
          tier_families?: Json | null
          tiers?: Json | null
          weights?: Json | null
        }
        Update: {
          accents?: Json | null
          aliases?: Json | null
          box_location?: string | null
          category?: string
          colours?: Json | null
          confidence_rating?: number | null
          family?: string | null
          hook_size_max?: number | null
          hook_size_min?: number | null
          hook_styles?: Json | null
          id?: number
          imitation?: string | null
          materials_summary?: string | null
          name?: string
          original_count?: number | null
          season_notes?: string | null
          sub_category?: string | null
          tactics_notes?: string | null
          tier_families?: Json | null
          tiers?: Json | null
          weights?: Json | null
        }
        Relationships: []
      }
      flies_legacy_20260423: {
        Row: {
          box_location: string | null
          confidence_rating: string | null
          created_at: string | null
          fly_type_id: number | null
          hook_size_max: string | null
          hook_size_min: string | null
          id: number
          imitation: string | null
          life_stage: string | null
          materials_summary: string | null
          pattern_name: string | null
          primary_colours: string | null
          season_notes: string | null
          sub_category: string | null
          tactics_notes: string | null
          top_category: string | null
          water_type: string | null
          weight_buoyancy: string | null
        }
        ComputedFields: never
        Insert: {
          box_location?: string | null
          confidence_rating?: string | null
          created_at?: string | null
          fly_type_id?: number | null
          hook_size_max?: string | null
          hook_size_min?: string | null
          id?: number
          imitation?: string | null
          life_stage?: string | null
          materials_summary?: string | null
          pattern_name?: string | null
          primary_colours?: string | null
          season_notes?: string | null
          sub_category?: string | null
          tactics_notes?: string | null
          top_category?: string | null
          water_type?: string | null
          weight_buoyancy?: string | null
        }
        Update: {
          box_location?: string | null
          confidence_rating?: string | null
          created_at?: string | null
          fly_type_id?: number | null
          hook_size_max?: string | null
          hook_size_min?: string | null
          id?: number
          imitation?: string | null
          life_stage?: string | null
          materials_summary?: string | null
          pattern_name?: string | null
          primary_colours?: string | null
          season_notes?: string | null
          sub_category?: string | null
          tactics_notes?: string | null
          top_category?: string | null
          water_type?: string | null
          weight_buoyancy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flies_fly_type_id_fkey"
            columns: ["fly_type_id"]
            isOneToOne: false
            referencedRelation: "fly_types"
            referencedColumns: ["fly_type_id"]
          },
        ]
      }
      fly_colour_requests: {
        Row: {
          colour: string
          colour_raw: string | null
          created_at: string
          fly_id: number
          id: number
          pattern_name: string
          request_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          colour: string
          colour_raw?: string | null
          created_at?: string
          fly_id: number
          id?: never
          pattern_name: string
          request_id: string
          user_id?: string
        }
        Update: {
          colour?: string
          colour_raw?: string | null
          created_at?: string
          fly_id?: number
          id?: never
          pattern_name?: string
          request_id?: string
          user_id?: string
        }
        Relationships: []
      }
      fly_lines: {
        Row: {
          active: boolean
          created_at: string
          density: string | null
          description: string | null
          id: number
          max_rod_weight: number
          min_rod_weight: number
          name: string
          order_hint: number
          sink_rate_ips: number | null
          water_types: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          density?: string | null
          description?: string | null
          id?: never
          max_rod_weight?: number
          min_rod_weight?: number
          name: string
          order_hint?: number
          sink_rate_ips?: number | null
          water_types?: string[]
        }
        Update: {
          active?: boolean
          created_at?: string
          density?: string | null
          description?: string | null
          id?: never
          max_rod_weight?: number
          min_rod_weight?: number
          name?: string
          order_hint?: number
          sink_rate_ips?: number | null
          water_types?: string[]
        }
        Relationships: []
      }
      fly_monthly_availability: {
        Row: {
          id: number
          month: number
          notes: string | null
          pattern_name: string
          relevance: string | null
          source: string | null
          water_type_id: number | null
        }
        ComputedFields: never
        Insert: {
          id: number
          month: number
          notes?: string | null
          pattern_name: string
          relevance?: string | null
          source?: string | null
          water_type_id?: number | null
        }
        Update: {
          id?: number
          month?: number
          notes?: string | null
          pattern_name?: string
          relevance?: string | null
          source?: string | null
          water_type_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fly_monthly_availability_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      fly_species: {
        Row: {
          common_name: string
          description: string | null
          family_group: string | null
          fly_type_id: number | null
          latin_name: string | null
          order_name: string | null
          species_id: number
        }
        ComputedFields: never
        Insert: {
          common_name: string
          description?: string | null
          family_group?: string | null
          fly_type_id?: number | null
          latin_name?: string | null
          order_name?: string | null
          species_id: number
        }
        Update: {
          common_name?: string
          description?: string | null
          family_group?: string | null
          fly_type_id?: number | null
          latin_name?: string | null
          order_name?: string | null
          species_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "fly_species_fly_type_id_fkey"
            columns: ["fly_type_id"]
            isOneToOne: false
            referencedRelation: "fly_types"
            referencedColumns: ["fly_type_id"]
          },
        ]
      }
      fly_species_link: {
        Row: {
          id: number
          is_primary: number | null
          life_stage: string | null
          notes: string | null
          pattern_name: string
          species_id: number | null
        }
        ComputedFields: never
        Insert: {
          id: number
          is_primary?: number | null
          life_stage?: string | null
          notes?: string | null
          pattern_name: string
          species_id?: number | null
        }
        Update: {
          id?: number
          is_primary?: number | null
          life_stage?: string | null
          notes?: string | null
          pattern_name?: string
          species_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fly_species_link_species_id_fkey"
            columns: ["species_id"]
            isOneToOne: false
            referencedRelation: "fly_species"
            referencedColumns: ["species_id"]
          },
        ]
      }
      fly_suitability_truth: {
        Row: {
          fly_name: string
          generated_at: string | null
          month: number
          suitability: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          fly_name: string
          generated_at?: string | null
          month: number
          suitability: string
          water_type_id: number
        }
        Update: {
          fly_name?: string
          generated_at?: string | null
          month?: number
          suitability?: string
          water_type_id?: number
        }
        Relationships: []
      }
      fly_thumbnails: {
        Row: {
          created_at: string | null
          id: number
          image_url: string | null
          is_primary: number
          local_path: string | null
          match_score: number | null
          pattern_name: string
          source: string
          title_matched: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: number
          image_url?: string | null
          is_primary?: number
          local_path?: string | null
          match_score?: number | null
          pattern_name: string
          source: string
          title_matched?: string | null
        }
        Update: {
          created_at?: string | null
          id?: number
          image_url?: string | null
          is_primary?: number
          local_path?: string | null
          match_score?: number | null
          pattern_name?: string
          source?: string
          title_matched?: string | null
        }
        Relationships: []
      }
      fly_types: {
        Row: {
          description: string | null
          fly_type: string
          fly_type_id: number
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          fly_type: string
          fly_type_id: number
        }
        Update: {
          description?: string | null
          fly_type?: string
          fly_type_id?: number
        }
        Relationships: []
      }
      fly_water_type_monthly: {
        Row: {
          evidence_count: number | null
          id: number
          month: number
          pattern_name: string
          source: string | null
          suitability: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          evidence_count?: number | null
          id?: number
          month: number
          pattern_name: string
          source?: string | null
          suitability: string
          water_type_id: number
        }
        Update: {
          evidence_count?: number | null
          id?: number
          month?: number
          pattern_name?: string
          source?: string | null
          suitability?: string
          water_type_id?: number
        }
        Relationships: []
      }
      fly_water_types: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          pattern_name: string
          suitability: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          pattern_name: string
          suitability: string
          water_type_id: number
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          pattern_name?: string
          suitability?: string
          water_type_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "fly_water_types_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      group_memberships: {
        Row: {
          group_id: string
          invited_at: string | null
          invited_by_profile_id: string | null
          joined_at: string | null
          membership_id: string
          profile_id: string
          removed_at: string | null
          role: string
          status: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          invited_at?: string | null
          invited_by_profile_id?: string | null
          joined_at?: string | null
          membership_id?: string
          profile_id: string
          removed_at?: string | null
          role?: string
          status?: string
        }
        Update: {
          group_id?: string
          invited_at?: string | null
          invited_by_profile_id?: string | null
          joined_at?: string | null
          membership_id?: string
          profile_id?: string
          removed_at?: string | null
          role?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_memberships_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "social_groups"
            referencedColumns: ["group_id"]
          },
          {
            foreignKeyName: "group_memberships_invited_by_profile_id_fkey"
            columns: ["invited_by_profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "group_memberships_invited_by_profile_id_fkey"
            columns: ["invited_by_profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "group_memberships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "group_memberships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      harvested_events: {
        Row: {
          areas_json: Json | null
          catch_form_json: Json | null
          conditions_json: Json | null
          created_at: string
          flies_json: Json | null
          flies_raw_json: Json | null
          id: number
          raw_text_segment: string
          report_date: string
          source_name: string
          source_type: string
          source_url: string
          tactics_json: Json | null
          venue_name: string
          venue_name_raw: string | null
        }
        ComputedFields: never
        Insert: {
          areas_json?: Json | null
          catch_form_json?: Json | null
          conditions_json?: Json | null
          created_at: string
          flies_json?: Json | null
          flies_raw_json?: Json | null
          id?: number
          raw_text_segment: string
          report_date: string
          source_name: string
          source_type: string
          source_url: string
          tactics_json?: Json | null
          venue_name: string
          venue_name_raw?: string | null
        }
        Update: {
          areas_json?: Json | null
          catch_form_json?: Json | null
          conditions_json?: Json | null
          created_at?: string
          flies_json?: Json | null
          flies_raw_json?: Json | null
          id?: number
          raw_text_segment?: string
          report_date?: string
          source_name?: string
          source_type?: string
          source_url?: string
          tactics_json?: Json | null
          venue_name?: string
          venue_name_raw?: string | null
        }
        Relationships: []
      }
      hook_sizes: {
        Row: {
          created_at: string | null
          hook_size: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          hook_size?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          hook_size?: string | null
          id?: number
        }
        Relationships: []
      }
      leaderboard_entries: {
        Row: {
          created_at: string
          entry_id: string
          fish_id: string
          group_id: string | null
          length_cm: number | null
          length_in: number | null
          profile_id: string
          rank: number | null
          scope: string
          season: string | null
          species: string
          venue_id: string | null
          venue_percentile: number | null
          verification_tier: number
          weight_kg: number | null
          weight_lb: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_id?: string
          fish_id: string
          group_id?: string | null
          length_cm?: number | null
          length_in?: number | null
          profile_id: string
          rank?: number | null
          scope: string
          season?: string | null
          species: string
          venue_id?: string | null
          venue_percentile?: number | null
          verification_tier: number
          weight_kg?: number | null
          weight_lb?: number | null
        }
        Update: {
          created_at?: string
          entry_id?: string
          fish_id?: string
          group_id?: string | null
          length_cm?: number | null
          length_in?: number | null
          profile_id?: string
          rank?: number | null
          scope?: string
          season?: string | null
          species?: string
          venue_id?: string | null
          venue_percentile?: number | null
          verification_tier?: number
          weight_kg?: number | null
          weight_lb?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "leaderboard_entries_fish_id_fkey"
            columns: ["fish_id"]
            isOneToOne: true
            referencedRelation: "notable_fish"
            referencedColumns: ["fish_id"]
          },
          {
            foreignKeyName: "leaderboard_entries_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "social_groups"
            referencedColumns: ["group_id"]
          },
          {
            foreignKeyName: "leaderboard_entries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "leaderboard_entries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "leaderboard_entries_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      leaders: {
        Row: {
          active: boolean
          brand: string | null
          breaking_strain_lb: number | null
          butt_diameter_mm: number | null
          created_at: string | null
          id: number
          length_ft: number | null
          material: string | null
          max_rod_weight: number
          min_rod_weight: number
          order_hint: number
          tippet_diameter_mm: number | null
          type: string | null
          typical_use: string | null
          water_types: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          brand?: string | null
          breaking_strain_lb?: number | null
          butt_diameter_mm?: number | null
          created_at?: string | null
          id?: never
          length_ft?: number | null
          material?: string | null
          max_rod_weight?: number
          min_rod_weight?: number
          order_hint?: number
          tippet_diameter_mm?: number | null
          type?: string | null
          typical_use?: string | null
          water_types?: string[]
        }
        Update: {
          active?: boolean
          brand?: string | null
          breaking_strain_lb?: number | null
          butt_diameter_mm?: number | null
          created_at?: string | null
          id?: never
          length_ft?: number | null
          material?: string | null
          max_rod_weight?: number
          min_rod_weight?: number
          order_hint?: number
          tippet_diameter_mm?: number | null
          type?: string | null
          typical_use?: string | null
          water_types?: string[]
        }
        Relationships: []
      }
      lines: {
        Row: {
          buoyancy: string | null
          created_at: string | null
          description: string | null
          friendly_name: string | null
          id: number
          line_family: string | null
          line_type_code: string | null
          line_weight_label: string | null
          sink_rate_ips: string | null
          typical_usage: string | null
          typical_weight_max_wt: string | null
          typical_weight_min_wt: string | null
        }
        ComputedFields: never
        Insert: {
          buoyancy?: string | null
          created_at?: string | null
          description?: string | null
          friendly_name?: string | null
          id?: number
          line_family?: string | null
          line_type_code?: string | null
          line_weight_label?: string | null
          sink_rate_ips?: string | null
          typical_usage?: string | null
          typical_weight_max_wt?: string | null
          typical_weight_min_wt?: string | null
        }
        Update: {
          buoyancy?: string | null
          created_at?: string | null
          description?: string | null
          friendly_name?: string | null
          id?: number
          line_family?: string | null
          line_type_code?: string | null
          line_weight_label?: string | null
          sink_rate_ips?: string | null
          typical_usage?: string | null
          typical_weight_max_wt?: string | null
          typical_weight_min_wt?: string | null
        }
        Relationships: []
      }
      lines_from_reports: {
        Row: {
          created_at: string | null
          id: number
          line_type: string | null
          mentions_in_671_reports: string | null
          sink_rate: string | null
          your_notes: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: number
          line_type?: string | null
          mentions_in_671_reports?: string | null
          sink_rate?: string | null
          your_notes?: string | null
        }
        Update: {
          created_at?: string | null
          id?: number
          line_type?: string | null
          mentions_in_671_reports?: string | null
          sink_rate?: string | null
          your_notes?: string | null
        }
        Relationships: []
      }
      method_aliases: {
        Row: {
          canonical: string
          category: string
          raw: string
        }
        ComputedFields: never
        Insert: {
          canonical: string
          category: string
          raw: string
        }
        Update: {
          canonical?: string
          category?: string
          raw?: string
        }
        Relationships: [
          {
            foreignKeyName: "method_aliases_canonical_fkey"
            columns: ["canonical"]
            isOneToOne: false
            referencedRelation: "method_canonical"
            referencedColumns: ["canonical"]
          },
        ]
      }
      method_canonical: {
        Row: {
          canonical: string
          category: string
          mentions: number
        }
        ComputedFields: never
        Insert: {
          canonical: string
          category: string
          mentions?: number
        }
        Update: {
          canonical?: string
          category?: string
          mentions?: number
        }
        Relationships: []
      }
      notable_fish: {
        Row: {
          check_edit_clean: boolean | null
          check_location_pass: boolean | null
          check_measure_in_frame: boolean | null
          check_plausibility_pass: boolean | null
          check_time_pass: boolean | null
          confidence_score: number
          exif_device: string | null
          exif_edited: boolean | null
          exif_latitude: number | null
          exif_longitude: number | null
          exif_subject_distance_m: number | null
          exif_taken_at: string | null
          fish_id: string
          is_active: boolean
          is_personal_best: boolean
          is_platform_record: boolean
          is_venue_alltime_record: boolean
          is_venue_season_record: boolean
          length_cm: number | null
          length_in: number | null
          measurement_entered_at: string
          measurement_unit: string
          n_witnesses: number
          photo_uploaded_at: string | null
          photo_url: string | null
          platform_percentile: number | null
          profile_id: string
          session_id: string | null
          species: string
          submitted_at: string
          updated_at: string
          venue_id: string | null
          venue_name: string
          venue_percentile: number | null
          verification_tier: number
          weight_kg: number | null
          weight_lb: number | null
        }
        ComputedFields: never
        Insert: {
          check_edit_clean?: boolean | null
          check_location_pass?: boolean | null
          check_measure_in_frame?: boolean | null
          check_plausibility_pass?: boolean | null
          check_time_pass?: boolean | null
          confidence_score?: number
          exif_device?: string | null
          exif_edited?: boolean | null
          exif_latitude?: number | null
          exif_longitude?: number | null
          exif_subject_distance_m?: number | null
          exif_taken_at?: string | null
          fish_id?: string
          is_active?: boolean
          is_personal_best?: boolean
          is_platform_record?: boolean
          is_venue_alltime_record?: boolean
          is_venue_season_record?: boolean
          length_cm?: number | null
          length_in?: number | null
          measurement_entered_at: string
          measurement_unit?: string
          n_witnesses?: number
          photo_uploaded_at?: string | null
          photo_url?: string | null
          platform_percentile?: number | null
          profile_id: string
          session_id?: string | null
          species: string
          submitted_at?: string
          updated_at?: string
          venue_id?: string | null
          venue_name: string
          venue_percentile?: number | null
          verification_tier?: number
          weight_kg?: number | null
          weight_lb?: number | null
        }
        Update: {
          check_edit_clean?: boolean | null
          check_location_pass?: boolean | null
          check_measure_in_frame?: boolean | null
          check_plausibility_pass?: boolean | null
          check_time_pass?: boolean | null
          confidence_score?: number
          exif_device?: string | null
          exif_edited?: boolean | null
          exif_latitude?: number | null
          exif_longitude?: number | null
          exif_subject_distance_m?: number | null
          exif_taken_at?: string | null
          fish_id?: string
          is_active?: boolean
          is_personal_best?: boolean
          is_platform_record?: boolean
          is_venue_alltime_record?: boolean
          is_venue_season_record?: boolean
          length_cm?: number | null
          length_in?: number | null
          measurement_entered_at?: string
          measurement_unit?: string
          n_witnesses?: number
          photo_uploaded_at?: string | null
          photo_url?: string | null
          platform_percentile?: number | null
          profile_id?: string
          session_id?: string | null
          species?: string
          submitted_at?: string
          updated_at?: string
          venue_id?: string | null
          venue_name?: string
          venue_percentile?: number | null
          verification_tier?: number
          weight_kg?: number | null
          weight_lb?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "notable_fish_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "notable_fish_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "notable_fish_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notable_fish_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      notification_logs: {
        Row: {
          created_at: string
          log_id: string
          notification_type: string
          profile_id: string
          push_sent: boolean
          push_sent_at: string | null
          push_success: boolean | null
          reference_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          log_id?: string
          notification_type: string
          profile_id: string
          push_sent?: boolean
          push_sent_at?: string | null
          push_success?: boolean | null
          reference_id?: string | null
        }
        Update: {
          created_at?: string
          log_id?: string
          notification_type?: string
          profile_id?: string
          push_sent?: boolean
          push_sent_at?: string | null
          push_success?: boolean | null
          reference_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_logs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "notification_logs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      outbound_email_log: {
        Row: {
          function_name: string
          id: number
          recipient: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          function_name: string
          id?: never
          recipient: string
          sent_at?: string
          user_id: string
        }
        Update: {
          function_name?: string
          id?: never
          recipient?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pattern_discovery_meta: {
        Row: {
          min_confidence: number | null
          min_samples: number | null
          n_fly_patterns: number | null
          n_hatch_patterns: number | null
          n_patterns_discovered: number | null
          n_reports: number | null
          n_sessions: number | null
          notes: string | null
          run_date: string
          run_id: number
          script_version: string | null
          significance_level: number | null
        }
        ComputedFields: never
        Insert: {
          min_confidence?: number | null
          min_samples?: number | null
          n_fly_patterns?: number | null
          n_hatch_patterns?: number | null
          n_patterns_discovered?: number | null
          n_reports?: number | null
          n_sessions?: number | null
          notes?: string | null
          run_date: string
          run_id?: never
          script_version?: string | null
          significance_level?: number | null
        }
        Update: {
          min_confidence?: number | null
          min_samples?: number | null
          n_fly_patterns?: number | null
          n_hatch_patterns?: number | null
          n_patterns_discovered?: number | null
          n_reports?: number | null
          n_sessions?: number | null
          notes?: string | null
          run_date?: string
          run_id?: never
          script_version?: string | null
          significance_level?: number | null
        }
        Relationships: []
      }
      pattern_fly_conditions: {
        Row: {
          condition_type: string
          condition_value: string
          confidence: number
          created_at: string
          fly_name: string
          lift: number
          month: number | null
          n_mentions: number
          pattern_id: number
          pct_of_condition: number
          pct_overall: number
          rank_in_condition: number | null
          water_type_id: number | null
        }
        ComputedFields: never
        Insert: {
          condition_type: string
          condition_value: string
          confidence: number
          created_at?: string
          fly_name: string
          lift: number
          month?: number | null
          n_mentions: number
          pattern_id?: never
          pct_of_condition: number
          pct_overall: number
          rank_in_condition?: number | null
          water_type_id?: number | null
        }
        Update: {
          condition_type?: string
          condition_value?: string
          confidence?: number
          created_at?: string
          fly_name?: string
          lift?: number
          month?: number | null
          n_mentions?: number
          pattern_id?: never
          pct_of_condition?: number
          pct_overall?: number
          rank_in_condition?: number | null
          water_type_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pattern_fly_conditions_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      pattern_hatch_weather: {
        Row: {
          confidence: number
          created_at: string
          fly_lift: number | null
          hatch_intensity: string
          month: number
          n_observations: number
          pattern_id: number
          recommended_flies: string | null
          species_id: number
          species_name: string
          temp_band: string | null
          water_type_id: number | null
        }
        ComputedFields: never
        Insert: {
          confidence: number
          created_at?: string
          fly_lift?: number | null
          hatch_intensity: string
          month: number
          n_observations: number
          pattern_id?: never
          recommended_flies?: string | null
          species_id: number
          species_name: string
          temp_band?: string | null
          water_type_id?: number | null
        }
        Update: {
          confidence?: number
          created_at?: string
          fly_lift?: number | null
          hatch_intensity?: string
          month?: number
          n_observations?: number
          pattern_id?: never
          recommended_flies?: string | null
          species_id?: number
          species_name?: string
          temp_band?: string | null
          water_type_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pattern_hatch_weather_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      pattern_weather_effects: {
        Row: {
          baseline_catch: number
          ci_lower: number | null
          ci_upper: number | null
          cohen_d: number | null
          condition_value: string
          confidence: number
          created_at: string
          effect_size: number
          is_interaction: boolean | null
          mean_catch: number
          month: number | null
          n_sessions: number
          n_venues: number | null
          p_value: number | null
          pattern_id: number
          source: string
          variable: string
          water_type_id: number | null
        }
        ComputedFields: never
        Insert: {
          baseline_catch: number
          ci_lower?: number | null
          ci_upper?: number | null
          cohen_d?: number | null
          condition_value: string
          confidence: number
          created_at?: string
          effect_size: number
          is_interaction?: boolean | null
          mean_catch: number
          month?: number | null
          n_sessions: number
          n_venues?: number | null
          p_value?: number | null
          pattern_id?: never
          source: string
          variable: string
          water_type_id?: number | null
        }
        Update: {
          baseline_catch?: number
          ci_lower?: number | null
          ci_upper?: number | null
          cohen_d?: number | null
          condition_value?: string
          confidence?: number
          created_at?: string
          effect_size?: number
          is_interaction?: boolean | null
          mean_catch?: number
          month?: number | null
          n_sessions?: number
          n_venues?: number | null
          p_value?: number | null
          pattern_id?: never
          source?: string
          variable?: string
          water_type_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pattern_weather_effects_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      prediction_params: {
        Row: {
          last_validated: string | null
          source: string
          target: string
          top_n: number
          use_cross_venue: number
          venue: string
          venue_weight: number
          w_humidity: number
          w_precipitation: number
          w_pressure: number
          w_temperature: number
          w_wind_speed: number
          week_window: number
          year_decay: number
        }
        ComputedFields: never
        Insert: {
          last_validated?: string | null
          source?: string
          target: string
          top_n?: number
          use_cross_venue?: number
          venue: string
          venue_weight?: number
          w_humidity?: number
          w_precipitation?: number
          w_pressure?: number
          w_temperature?: number
          w_wind_speed?: number
          week_window?: number
          year_decay?: number
        }
        Update: {
          last_validated?: string | null
          source?: string
          target?: string
          top_n?: number
          use_cross_venue?: number
          venue?: string
          venue_weight?: number
          w_humidity?: number
          w_precipitation?: number
          w_pressure?: number
          w_temperature?: number
          w_wind_speed?: number
          week_window?: number
          year_decay?: number
        }
        Relationships: []
      }
      queries: {
        Row: {
          advice_json: Json | null
          advice_text: string | null
          created_at: string | null
          email_sent: boolean | null
          email_sent_at: string | null
          id: string
          map_image_url: string | null
          query_date: string
          recommended_locations: Json | null
          user_id: string
          venue: string
          weather_data: Json | null
        }
        ComputedFields: never
        Insert: {
          advice_json?: Json | null
          advice_text?: string | null
          created_at?: string | null
          email_sent?: boolean | null
          email_sent_at?: string | null
          id?: string
          map_image_url?: string | null
          query_date: string
          recommended_locations?: Json | null
          user_id: string
          venue: string
          weather_data?: Json | null
        }
        Update: {
          advice_json?: Json | null
          advice_text?: string | null
          created_at?: string | null
          email_sent?: boolean | null
          email_sent_at?: string | null
          id?: string
          map_image_url?: string | null
          query_date?: string
          recommended_locations?: Json | null
          user_id?: string
          venue?: string
          weather_data?: Json | null
        }
        Relationships: []
      }
      query_cache: {
        Row: {
          advice_text: string | null
          cache_key: string
          created_at: string
          expires_at: string
          id: string
          response_data: Json | null
          venue: string | null
          weather_signature: string | null
          week_num: number | null
        }
        ComputedFields: never
        Insert: {
          advice_text?: string | null
          cache_key: string
          created_at?: string
          expires_at?: string
          id?: string
          response_data?: Json | null
          venue?: string | null
          weather_signature?: string | null
          week_num?: number | null
        }
        Update: {
          advice_text?: string | null
          cache_key?: string
          created_at?: string
          expires_at?: string
          id?: string
          response_data?: Json | null
          venue?: string | null
          weather_signature?: string | null
          week_num?: number | null
        }
        Relationships: []
      }
      reference_data: {
        Row: {
          category: string
          id: string
          usage_count: number | null
          value: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          id?: string
          usage_count?: number | null
          value: string
          venue?: string | null
        }
        Update: {
          category?: string
          id?: string
          usage_count?: number | null
          value?: string
          venue?: string | null
        }
        Relationships: []
      }
      regions: {
        Row: {
          country: string | null
          essential_fly_mapping: string | null
          region_id: number
          region_name: string
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          essential_fly_mapping?: string | null
          region_id: number
          region_name: string
          sort_order?: number | null
        }
        Update: {
          country?: string | null
          essential_fly_mapping?: string | null
          region_id?: number
          region_name?: string
          sort_order?: number | null
        }
        Relationships: []
      }
      report_advice_confidence: {
        Row: {
          confidence_score: number | null
          date_span_years: number | null
          n_reports: number | null
          pct_flies: number | null
          pct_weather: number | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          date_span_years?: number | null
          n_reports?: number | null
          pct_flies?: number | null
          pct_weather?: number | null
          venue_name: string
        }
        Update: {
          confidence_score?: number | null
          date_span_years?: number | null
          n_reports?: number | null
          pct_flies?: number | null
          pct_weather?: number | null
          venue_name?: string
        }
        Relationships: []
      }
      report_condition_fly_rankings: {
        Row: {
          condition_type: string
          condition_value: string
          fly_name: string
          mention_count: number | null
          mention_pct: number | null
          n_reports: number | null
          rank: number | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          condition_type: string
          condition_value: string
          fly_name: string
          mention_count?: number | null
          mention_pct?: number | null
          n_reports?: number | null
          rank?: number | null
          venue_name: string
        }
        Update: {
          condition_type?: string
          condition_value?: string
          fly_name?: string
          mention_count?: number | null
          mention_pct?: number | null
          n_reports?: number | null
          rank?: number | null
          venue_name?: string
        }
        Relationships: []
      }
      report_method_rankings: {
        Row: {
          mention_count: number | null
          method: string
          method_name: string
          month: number
          rank: number | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          mention_count?: number | null
          method: string
          method_name: string
          month: number
          rank?: number | null
          venue_name: string
        }
        Update: {
          mention_count?: number | null
          method?: string
          method_name?: string
          month?: number
          rank?: number | null
          venue_name?: string
        }
        Relationships: []
      }
      report_seasonal_fly_rankings: {
        Row: {
          fly_name: string
          mention_count: number | null
          mention_pct: number | null
          month: number
          month_name: string | null
          n_reports: number | null
          rank: number | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          fly_name: string
          mention_count?: number | null
          mention_pct?: number | null
          month: number
          month_name?: string | null
          n_reports?: number | null
          rank?: number | null
          venue_name: string
        }
        Update: {
          fly_name?: string
          mention_count?: number | null
          mention_pct?: number | null
          month?: number
          month_name?: string | null
          n_reports?: number | null
          rank?: number | null
          venue_name?: string
        }
        Relationships: []
      }
      report_sources: {
        Row: {
          check_interval_days: number
          created_at: string
          discovery_strategy: string
          extract_strategy: string
          hub_url: string
          is_active: boolean
          last_checked: string | null
          last_new_report: string | null
          n_reports_total: number
          n_venues: number
          notes: string | null
          source_domain: string
          source_id: number
          source_name: string
          source_type: string
          split_strategy: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          check_interval_days?: number
          created_at?: string
          discovery_strategy?: string
          extract_strategy?: string
          hub_url: string
          is_active?: boolean
          last_checked?: string | null
          last_new_report?: string | null
          n_reports_total?: number
          n_venues?: number
          notes?: string | null
          source_domain: string
          source_id?: never
          source_name: string
          source_type?: string
          split_strategy?: string
          updated_at?: string
        }
        Update: {
          check_interval_days?: number
          created_at?: string
          discovery_strategy?: string
          extract_strategy?: string
          hub_url?: string
          is_active?: boolean
          last_checked?: string | null
          last_new_report?: string | null
          n_reports_total?: number
          n_venues?: number
          notes?: string | null
          source_domain?: string
          source_id?: never
          source_name?: string
          source_type?: string
          split_strategy?: string
          updated_at?: string
        }
        Relationships: []
      }
      report_venue_profiles: {
        Row: {
          date_end: string | null
          date_start: string | null
          latitude: number | null
          longitude: number | null
          mean_rod_avg: number | null
          n_reports: number | null
          pct_flies: number | null
          pct_methods: number | null
          pct_weather: number | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          date_end?: string | null
          date_start?: string | null
          latitude?: number | null
          longitude?: number | null
          mean_rod_avg?: number | null
          n_reports?: number | null
          pct_flies?: number | null
          pct_methods?: number | null
          pct_weather?: number | null
          venue_name: string
        }
        Update: {
          date_end?: string | null
          date_start?: string | null
          latitude?: number | null
          longitude?: number | null
          mean_rod_avg?: number | null
          n_reports?: number | null
          pct_flies?: number | null
          pct_methods?: number | null
          pct_weather?: number | null
          venue_name?: string
        }
        Relationships: []
      }
      reports_enriched: {
        Row: {
          best_spots: string[] | null
          content: string | null
          content_original: string | null
          created_at: string | null
          date: string
          fish_killed: string | null
          fish_released: string | null
          flies: string[] | null
          granularity: string | null
          headers: string | null
          humidity_mean_week: number | null
          id: string
          methods: string[] | null
          precip_mm: number | null
          precip_total_mm_week: number | null
          pressure_change: number | null
          pressure_max_week: number | null
          pressure_mean_std: number | null
          pressure_mean_week: number | null
          pressure_min_week: number | null
          report_url: string | null
          returns: number | null
          rod_average: number | null
          storm_days_week: number | null
          summary: string | null
          sunshine_hours_week: number | null
          t_avg_day: number | null
          t_max_day: number | null
          t_max_week: number | null
          t_mean_change: number | null
          t_mean_std: number | null
          t_mean_week: number | null
          t_min_day: number | null
          t_min_week: number | null
          text: string | null
          url: string | null
          venue: string
          venue_type: string | null
          water_level: string | null
          water_temp_week: number | null
          weather: string[] | null
          weather_venue: string | null
          week_start: string | null
          wind_dir_compass: string | null
          wind_dir_deg: number | null
          wind_dir_deg_week: number | null
          wind_speed_change: number | null
          wind_speed_max_week: number | null
          wind_speed_mean_week: number | null
          wind_speed_mps: number | null
          wind_speed_std: number | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          best_spots?: string[] | null
          content?: string | null
          content_original?: string | null
          created_at?: string | null
          date: string
          fish_killed?: string | null
          fish_released?: string | null
          flies?: string[] | null
          granularity?: string | null
          headers?: string | null
          humidity_mean_week?: number | null
          id?: string
          methods?: string[] | null
          precip_mm?: number | null
          precip_total_mm_week?: number | null
          pressure_change?: number | null
          pressure_max_week?: number | null
          pressure_mean_std?: number | null
          pressure_mean_week?: number | null
          pressure_min_week?: number | null
          report_url?: string | null
          returns?: number | null
          rod_average?: number | null
          storm_days_week?: number | null
          summary?: string | null
          sunshine_hours_week?: number | null
          t_avg_day?: number | null
          t_max_day?: number | null
          t_max_week?: number | null
          t_mean_change?: number | null
          t_mean_std?: number | null
          t_mean_week?: number | null
          t_min_day?: number | null
          t_min_week?: number | null
          text?: string | null
          url?: string | null
          venue: string
          venue_type?: string | null
          water_level?: string | null
          water_temp_week?: number | null
          weather?: string[] | null
          weather_venue?: string | null
          week_start?: string | null
          wind_dir_compass?: string | null
          wind_dir_deg?: number | null
          wind_dir_deg_week?: number | null
          wind_speed_change?: number | null
          wind_speed_max_week?: number | null
          wind_speed_mean_week?: number | null
          wind_speed_mps?: number | null
          wind_speed_std?: number | null
          year?: number | null
        }
        Update: {
          best_spots?: string[] | null
          content?: string | null
          content_original?: string | null
          created_at?: string | null
          date?: string
          fish_killed?: string | null
          fish_released?: string | null
          flies?: string[] | null
          granularity?: string | null
          headers?: string | null
          humidity_mean_week?: number | null
          id?: string
          methods?: string[] | null
          precip_mm?: number | null
          precip_total_mm_week?: number | null
          pressure_change?: number | null
          pressure_max_week?: number | null
          pressure_mean_std?: number | null
          pressure_mean_week?: number | null
          pressure_min_week?: number | null
          report_url?: string | null
          returns?: number | null
          rod_average?: number | null
          storm_days_week?: number | null
          summary?: string | null
          sunshine_hours_week?: number | null
          t_avg_day?: number | null
          t_max_day?: number | null
          t_max_week?: number | null
          t_mean_change?: number | null
          t_mean_std?: number | null
          t_mean_week?: number | null
          t_min_day?: number | null
          t_min_week?: number | null
          text?: string | null
          url?: string | null
          venue?: string
          venue_type?: string | null
          water_level?: string | null
          water_temp_week?: number | null
          weather?: string[] | null
          weather_venue?: string | null
          week_start?: string | null
          wind_dir_compass?: string | null
          wind_dir_deg?: number | null
          wind_dir_deg_week?: number | null
          wind_speed_change?: number | null
          wind_speed_max_week?: number | null
          wind_speed_mean_week?: number | null
          wind_speed_mps?: number | null
          wind_speed_std?: number | null
          year?: number | null
        }
        Relationships: []
      }
      retrieves: {
        Row: {
          created_at: string | null
          depth_zone: string | null
          description: string | null
          id: number
          pace: string | null
          retrieve_name: string | null
          rod_position: string | null
          style: string | null
          typical_line: string | null
          water_type: string | null
          when_to_use: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          depth_zone?: string | null
          description?: string | null
          id?: number
          pace?: string | null
          retrieve_name?: string | null
          rod_position?: string | null
          style?: string | null
          typical_line?: string | null
          water_type?: string | null
          when_to_use?: string | null
        }
        Update: {
          created_at?: string | null
          depth_zone?: string | null
          description?: string | null
          id?: number
          pace?: string | null
          retrieve_name?: string | null
          rod_position?: string | null
          style?: string | null
          typical_line?: string | null
          water_type?: string | null
          when_to_use?: string | null
        }
        Relationships: []
      }
      rigs: {
        Row: {
          created_at: string | null
          depth_zone: string | null
          description: string | null
          dropper_count: string | null
          flies_on_rig: string | null
          id: number
          leader_length_ft: string | null
          point_fly_role: string | null
          rig_name: string | null
          style: string | null
          tippet_strength_lb: string | null
          typical_dropper_flies: string | null
          typical_point_flies: string | null
          water_type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          depth_zone?: string | null
          description?: string | null
          dropper_count?: string | null
          flies_on_rig?: string | null
          id?: number
          leader_length_ft?: string | null
          point_fly_role?: string | null
          rig_name?: string | null
          style?: string | null
          tippet_strength_lb?: string | null
          typical_dropper_flies?: string | null
          typical_point_flies?: string | null
          water_type?: string | null
        }
        Update: {
          created_at?: string | null
          depth_zone?: string | null
          description?: string | null
          dropper_count?: string | null
          flies_on_rig?: string | null
          id?: number
          leader_length_ft?: string | null
          point_fly_role?: string | null
          rig_name?: string | null
          style?: string | null
          tippet_strength_lb?: string | null
          typical_dropper_flies?: string | null
          typical_point_flies?: string | null
          water_type?: string | null
        }
        Relationships: []
      }
      river_advice_confidence: {
        Row: {
          confidence_tier: string | null
          data_volume_score: number | null
          fly_coverage_score: number | null
          n_sessions: number | null
          overall_confidence: number | null
          section_id: string
          section_name: string | null
          species_coverage_score: number | null
          temporal_coverage_score: number | null
          weather_coverage_score: number | null
        }
        ComputedFields: never
        Insert: {
          confidence_tier?: string | null
          data_volume_score?: number | null
          fly_coverage_score?: number | null
          n_sessions?: number | null
          overall_confidence?: number | null
          section_id: string
          section_name?: string | null
          species_coverage_score?: number | null
          temporal_coverage_score?: number | null
          weather_coverage_score?: number | null
        }
        Update: {
          confidence_tier?: string | null
          data_volume_score?: number | null
          fly_coverage_score?: number | null
          n_sessions?: number | null
          overall_confidence?: number | null
          section_id?: string
          section_name?: string | null
          species_coverage_score?: number | null
          temporal_coverage_score?: number | null
          weather_coverage_score?: number | null
        }
        Relationships: []
      }
      river_condition_modifiers: {
        Row: {
          catch_rate_modifier: number | null
          condition: string
          confidence: number | null
          section_id: string
          source: string | null
        }
        ComputedFields: never
        Insert: {
          catch_rate_modifier?: number | null
          condition: string
          confidence?: number | null
          section_id: string
          source?: string | null
        }
        Update: {
          catch_rate_modifier?: number | null
          condition?: string
          confidence?: number | null
          section_id?: string
          source?: string | null
        }
        Relationships: []
      }
      river_fly_recommendations: {
        Row: {
          confidence_n: number | null
          fly_1: string | null
          fly_2: string | null
          fly_3: string | null
          heavy_rain_flies: string | null
          high_water_style: string | null
          id: number
          method_detail: string | null
          month: number | null
          scope: string | null
          scope_id: string | null
          section_id: string | null
          species: string | null
          style: string | null
          temp_band: string | null
        }
        ComputedFields: never
        Insert: {
          confidence_n?: number | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          heavy_rain_flies?: string | null
          high_water_style?: string | null
          id?: number
          method_detail?: string | null
          month?: number | null
          scope?: string | null
          scope_id?: string | null
          section_id?: string | null
          species?: string | null
          style?: string | null
          temp_band?: string | null
        }
        Update: {
          confidence_n?: number | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          heavy_rain_flies?: string | null
          high_water_style?: string | null
          id?: number
          method_detail?: string | null
          month?: number | null
          scope?: string | null
          scope_id?: string | null
          section_id?: string | null
          species?: string | null
          style?: string | null
          temp_band?: string | null
        }
        Relationships: []
      }
      river_recommendation_lookup: {
        Row: {
          confidence_n: number | null
          fly_1: string | null
          fly_2: string | null
          fly_3: string | null
          id: number
          month: number | null
          rainfall_modifier: string | null
          recommended_style: string | null
          scope: string | null
          scope_id: string | null
          species: string | null
          temp_band: string | null
        }
        ComputedFields: never
        Insert: {
          confidence_n?: number | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          id?: number
          month?: number | null
          rainfall_modifier?: string | null
          recommended_style?: string | null
          scope?: string | null
          scope_id?: string | null
          species?: string | null
          temp_band?: string | null
        }
        Update: {
          confidence_n?: number | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          id?: number
          month?: number | null
          rainfall_modifier?: string | null
          recommended_style?: string | null
          scope?: string | null
          scope_id?: string | null
          species?: string | null
          temp_band?: string | null
        }
        Relationships: []
      }
      river_regional_defaults: {
        Row: {
          baseline_catch_rate: number | null
          cold_modifier: number | null
          default_style: string | null
          fly_1: string | null
          fly_2: string | null
          fly_3: string | null
          heavy_rain_modifier: number | null
          high_water_modifier: number | null
          low_water_modifier: number | null
          method_detail: string | null
          month: number
          n_events: number | null
          region_id: string
          region_name: string | null
          species: string
          strong_wind_modifier: number | null
          style_pct_dry: number | null
          style_pct_nymph: number | null
          style_pct_spider: number | null
          style_pct_streamer: number | null
          style_pct_wet: number | null
          warm_modifier: number | null
        }
        ComputedFields: never
        Insert: {
          baseline_catch_rate?: number | null
          cold_modifier?: number | null
          default_style?: string | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          heavy_rain_modifier?: number | null
          high_water_modifier?: number | null
          low_water_modifier?: number | null
          method_detail?: string | null
          month: number
          n_events?: number | null
          region_id: string
          region_name?: string | null
          species: string
          strong_wind_modifier?: number | null
          style_pct_dry?: number | null
          style_pct_nymph?: number | null
          style_pct_spider?: number | null
          style_pct_streamer?: number | null
          style_pct_wet?: number | null
          warm_modifier?: number | null
        }
        Update: {
          baseline_catch_rate?: number | null
          cold_modifier?: number | null
          default_style?: string | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          heavy_rain_modifier?: number | null
          high_water_modifier?: number | null
          low_water_modifier?: number | null
          method_detail?: string | null
          month?: number
          n_events?: number | null
          region_id?: string
          region_name?: string | null
          species?: string
          strong_wind_modifier?: number | null
          style_pct_dry?: number | null
          style_pct_nymph?: number | null
          style_pct_spider?: number | null
          style_pct_streamer?: number | null
          style_pct_wet?: number | null
          warm_modifier?: number | null
        }
        Relationships: []
      }
      river_seasonal_baselines: {
        Row: {
          blank_rate: number | null
          catch_rate: number | null
          fishing_type_norm: string
          month: number
          n_catch: number | null
          n_sessions: number | null
          region_id: string | null
          section_id: string
          section_name: string | null
          total_fish: number | null
        }
        ComputedFields: never
        Insert: {
          blank_rate?: number | null
          catch_rate?: number | null
          fishing_type_norm: string
          month: number
          n_catch?: number | null
          n_sessions?: number | null
          region_id?: string | null
          section_id: string
          section_name?: string | null
          total_fish?: number | null
        }
        Update: {
          blank_rate?: number | null
          catch_rate?: number | null
          fishing_type_norm?: string
          month?: number
          n_catch?: number | null
          n_sessions?: number | null
          region_id?: string | null
          section_id?: string
          section_name?: string | null
          total_fish?: number | null
        }
        Relationships: []
      }
      river_seasonal_flies: {
        Row: {
          catch_count: number | null
          fly_canonical: string | null
          month: number
          pct_of_month: number | null
          rank: number
          region_id: string
        }
        ComputedFields: never
        Insert: {
          catch_count?: number | null
          fly_canonical?: string | null
          month: number
          pct_of_month?: number | null
          rank: number
          region_id: string
        }
        Update: {
          catch_count?: number | null
          fly_canonical?: string | null
          month?: number
          pct_of_month?: number | null
          rank?: number
          region_id?: string
        }
        Relationships: []
      }
      river_section_profiles: {
        Row: {
          blank_rate: number | null
          catchment_group: string | null
          dominant_species: string | null
          grayling_pct: number | null
          mean_fish: number | null
          n_sessions: number | null
          nearest_water_station: string | null
          nearest_weather_station: string | null
          pct_fly_coverage: number | null
          pct_water_coverage: number | null
          pct_weather_coverage: number | null
          peak_month: number | null
          region_id: string | null
          region_name: string | null
          river_name: string | null
          salmon_pct: number | null
          section_id: string
          section_name: string | null
          trend_direction: string | null
          trend_significance: string | null
          water_station_dist_km: number | null
          weather_station_dist_km: number | null
        }
        ComputedFields: never
        Insert: {
          blank_rate?: number | null
          catchment_group?: string | null
          dominant_species?: string | null
          grayling_pct?: number | null
          mean_fish?: number | null
          n_sessions?: number | null
          nearest_water_station?: string | null
          nearest_weather_station?: string | null
          pct_fly_coverage?: number | null
          pct_water_coverage?: number | null
          pct_weather_coverage?: number | null
          peak_month?: number | null
          region_id?: string | null
          region_name?: string | null
          river_name?: string | null
          salmon_pct?: number | null
          section_id: string
          section_name?: string | null
          trend_direction?: string | null
          trend_significance?: string | null
          water_station_dist_km?: number | null
          weather_station_dist_km?: number | null
        }
        Update: {
          blank_rate?: number | null
          catchment_group?: string | null
          dominant_species?: string | null
          grayling_pct?: number | null
          mean_fish?: number | null
          n_sessions?: number | null
          nearest_water_station?: string | null
          nearest_weather_station?: string | null
          pct_fly_coverage?: number | null
          pct_water_coverage?: number | null
          pct_weather_coverage?: number | null
          peak_month?: number | null
          region_id?: string | null
          region_name?: string | null
          river_name?: string | null
          salmon_pct?: number | null
          section_id?: string
          section_name?: string | null
          trend_direction?: string | null
          trend_significance?: string | null
          water_station_dist_km?: number | null
          weather_station_dist_km?: number | null
        }
        Relationships: []
      }
      river_species_composition: {
        Row: {
          catch_count: number | null
          pct: number | null
          region_id: string | null
          section_id: string
          section_name: string | null
          species_group: string
          total_catches: number | null
        }
        ComputedFields: never
        Insert: {
          catch_count?: number | null
          pct?: number | null
          region_id?: string | null
          section_id: string
          section_name?: string | null
          species_group: string
          total_catches?: number | null
        }
        Update: {
          catch_count?: number | null
          pct?: number | null
          region_id?: string | null
          section_id?: string
          section_name?: string | null
          species_group?: string
          total_catches?: number | null
        }
        Relationships: []
      }
      rod_tree_migration: {
        Row: {
          migrated_at: string
          old_id: string
          old_table: string
          rig_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          migrated_at?: string
          old_id: string
          old_table: string
          rig_id: string
          user_id: string
        }
        Update: {
          migrated_at?: string
          old_id?: string
          old_table?: string
          rig_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rod_tree_migration_rig_id_fkey"
            columns: ["rig_id"]
            isOneToOne: false
            referencedRelation: "angler_rigs"
            referencedColumns: ["id"]
          },
        ]
      }
      rod_tree_migration_log: {
        Row: {
          applied_at: string
          id: number
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          id?: number
          result: NonNullable<Json>
          user_id: string
        }
        Update: {
          applied_at?: string
          id?: number
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      rods: {
        Row: {
          action: string | null
          created_at: string | null
          id: number
          length_ft: number | null
          line_weight: number | null
          manufacturer: string | null
          model: string | null
          notes: string | null
          owner: string | null
          pieces: number | null
          primary_use: string | null
          water_type: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          created_at?: string | null
          id?: never
          length_ft?: number | null
          line_weight?: number | null
          manufacturer?: string | null
          model?: string | null
          notes?: string | null
          owner?: string | null
          pieces?: number | null
          primary_use?: string | null
          water_type?: string | null
        }
        Update: {
          action?: string | null
          created_at?: string | null
          id?: never
          length_ft?: number | null
          line_weight?: number | null
          manufacturer?: string | null
          model?: string | null
          notes?: string | null
          owner?: string | null
          pieces?: number | null
          primary_use?: string | null
          water_type?: string | null
        }
        Relationships: []
      }
      session_events: {
        Row: {
          blank_confidence: string | null
          blank_reason: string | null
          change_from: Json | null
          change_reason: string | null
          change_to: Json | null
          client_event_id: string | null
          created_at: string | null
          depth_zone: string | null
          dropper_position: string | null
          edited_at: string | null
          event_cloud_pct: number | null
          event_conditions: string | null
          event_pressure: number | null
          event_pressure_trend: string | null
          event_rain_mm: number | null
          event_temp: number | null
          event_time: string | null
          event_type: string
          event_wind_dir: string | null
          event_wind_gusts: number | null
          event_wind_speed: number | null
          flies_on_cast: Json | null
          fly_known: boolean | null
          fly_pattern: string | null
          fly_position_unknown: boolean
          fly_size: number | null
          got_away_stage: string | null
          gps_accuracy: number | null
          gps_altitude: number | null
          gps_latitude: number | null
          gps_longitude: number | null
          id: string
          input_method: string | null
          is_best_fish: boolean | null
          kept_released: string | null
          latitude: number | null
          length_inches: number | null
          line_type: string | null
          longitude: number | null
          measurement_mode: string | null
          notes: string | null
          photo_url: string | null
          position_source: string | null
          quantity: number | null
          retrieve: string | null
          rig: string | null
          rig_position: string | null
          rod_index: number
          sensor_compass_deg: number | null
          sensor_light_lux: number | null
          sensor_pressure_hpa: number | null
          session_id: string
          size_estimate: string | null
          sort_order: number
          species: string | null
          spot: string | null
          style: string | null
          voice_transcript: string | null
          weight_display: string | null
          weight_lb: number | null
          weight_oz: number | null
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blank_reason?: string | null
          change_from?: Json | null
          change_reason?: string | null
          change_to?: Json | null
          client_event_id?: string | null
          created_at?: string | null
          depth_zone?: string | null
          dropper_position?: string | null
          edited_at?: string | null
          event_cloud_pct?: number | null
          event_conditions?: string | null
          event_pressure?: number | null
          event_pressure_trend?: string | null
          event_rain_mm?: number | null
          event_temp?: number | null
          event_time?: string | null
          event_type: string
          event_wind_dir?: string | null
          event_wind_gusts?: number | null
          event_wind_speed?: number | null
          flies_on_cast?: Json | null
          fly_known?: boolean | null
          fly_pattern?: string | null
          fly_position_unknown?: boolean
          fly_size?: number | null
          got_away_stage?: string | null
          gps_accuracy?: number | null
          gps_altitude?: number | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string
          input_method?: string | null
          is_best_fish?: boolean | null
          kept_released?: string | null
          latitude?: number | null
          length_inches?: number | null
          line_type?: string | null
          longitude?: number | null
          measurement_mode?: string | null
          notes?: string | null
          photo_url?: string | null
          position_source?: string | null
          quantity?: number | null
          retrieve?: string | null
          rig?: string | null
          rig_position?: string | null
          rod_index?: number
          sensor_compass_deg?: number | null
          sensor_light_lux?: number | null
          sensor_pressure_hpa?: number | null
          session_id: string
          size_estimate?: string | null
          sort_order: number
          species?: string | null
          spot?: string | null
          style?: string | null
          voice_transcript?: string | null
          weight_display?: string | null
          weight_lb?: number | null
          weight_oz?: number | null
        }
        Update: {
          blank_confidence?: string | null
          blank_reason?: string | null
          change_from?: Json | null
          change_reason?: string | null
          change_to?: Json | null
          client_event_id?: string | null
          created_at?: string | null
          depth_zone?: string | null
          dropper_position?: string | null
          edited_at?: string | null
          event_cloud_pct?: number | null
          event_conditions?: string | null
          event_pressure?: number | null
          event_pressure_trend?: string | null
          event_rain_mm?: number | null
          event_temp?: number | null
          event_time?: string | null
          event_type?: string
          event_wind_dir?: string | null
          event_wind_gusts?: number | null
          event_wind_speed?: number | null
          flies_on_cast?: Json | null
          fly_known?: boolean | null
          fly_pattern?: string | null
          fly_position_unknown?: boolean
          fly_size?: number | null
          got_away_stage?: string | null
          gps_accuracy?: number | null
          gps_altitude?: number | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string
          input_method?: string | null
          is_best_fish?: boolean | null
          kept_released?: string | null
          latitude?: number | null
          length_inches?: number | null
          line_type?: string | null
          longitude?: number | null
          measurement_mode?: string | null
          notes?: string | null
          photo_url?: string | null
          position_source?: string | null
          quantity?: number | null
          retrieve?: string | null
          rig?: string | null
          rig_position?: string | null
          rod_index?: number
          sensor_compass_deg?: number | null
          sensor_light_lux?: number | null
          sensor_pressure_hpa?: number | null
          session_id?: string
          size_estimate?: string | null
          sort_order?: number
          species?: string | null
          spot?: string | null
          style?: string | null
          voice_transcript?: string | null
          weight_display?: string | null
          weight_lb?: number | null
          weight_oz?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "session_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_rods: {
        Row: {
          angler_line_id: string | null
          angler_rig_id: string | null
          created_at: string
          dropper_count: number | null
          ended_at: string | null
          flies_on_cast: Json | null
          id: string
          is_active: boolean
          leader_id: number | null
          line_id: number | null
          line_name: string | null
          line_profile: string | null
          name: string | null
          rod_index: number
          rod_length_ft: number | null
          rod_weight: number | null
          session_id: string
          started_at: string
          style: string | null
          tippet_length_ft: number | null
          tippet_strength: number | null
          tippet_unit: string | null
        }
        ComputedFields: never
        Insert: {
          angler_line_id?: string | null
          angler_rig_id?: string | null
          created_at?: string
          dropper_count?: number | null
          ended_at?: string | null
          flies_on_cast?: Json | null
          id?: string
          is_active?: boolean
          leader_id?: number | null
          line_id?: number | null
          line_name?: string | null
          line_profile?: string | null
          name?: string | null
          rod_index: number
          rod_length_ft?: number | null
          rod_weight?: number | null
          session_id: string
          started_at?: string
          style?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
        }
        Update: {
          angler_line_id?: string | null
          angler_rig_id?: string | null
          created_at?: string
          dropper_count?: number | null
          ended_at?: string | null
          flies_on_cast?: Json | null
          id?: string
          is_active?: boolean
          leader_id?: number | null
          line_id?: number | null
          line_name?: string | null
          line_profile?: string | null
          name?: string | null
          rod_index?: number
          rod_length_ft?: number | null
          rod_weight?: number | null
          session_id?: string
          started_at?: string
          style?: string | null
          tippet_length_ft?: number | null
          tippet_strength?: number | null
          tippet_unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_rods_angler_line_id_fkey"
            columns: ["angler_line_id"]
            isOneToOne: false
            referencedRelation: "angler_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_rods_angler_rig_id_fkey"
            columns: ["angler_rig_id"]
            isOneToOne: false
            referencedRelation: "angler_rigs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_rods_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_summaries: {
        Row: {
          blank_confidence: string | null
          blanked: boolean
          created_at: string
          fish_per_hour: number | null
          id: string
          is_private: boolean
          satisfaction_score: number | null
          session_date: string
          session_hours: number | null
          session_id: string
          setup_change_log: NonNullable<Json>
          setup_changes_count: number
          total_fish: number
          user_id: string
          venue_id: string
          weather_periods: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          blank_confidence?: string | null
          blanked?: boolean
          created_at?: string
          fish_per_hour?: number | null
          id?: string
          is_private?: boolean
          satisfaction_score?: number | null
          session_date: string
          session_hours?: number | null
          session_id: string
          setup_change_log?: NonNullable<Json>
          setup_changes_count?: number
          total_fish?: number
          user_id: string
          venue_id: string
          weather_periods?: NonNullable<Json>
        }
        Update: {
          blank_confidence?: string | null
          blanked?: boolean
          created_at?: string
          fish_per_hour?: number | null
          id?: string
          is_private?: boolean
          satisfaction_score?: number | null
          session_date?: string
          session_hours?: number | null
          session_id?: string
          setup_change_log?: NonNullable<Json>
          setup_changes_count?: number
          total_fish?: number
          user_id?: string
          venue_id?: string
          weather_periods?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "session_summaries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_trails: {
        Row: {
          accuracy: number | null
          altitude: number | null
          compass_deg: number | null
          id: string
          latitude: number | null
          light_lux: number | null
          longitude: number | null
          pressure_hpa: number | null
          session_id: string
          sort_order: number
          timestamp: string
        }
        ComputedFields: never
        Insert: {
          accuracy?: number | null
          altitude?: number | null
          compass_deg?: number | null
          id?: string
          latitude?: number | null
          light_lux?: number | null
          longitude?: number | null
          pressure_hpa?: number | null
          session_id: string
          sort_order: number
          timestamp: string
        }
        Update: {
          accuracy?: number | null
          altitude?: number | null
          compass_deg?: number | null
          id?: string
          latitude?: number | null
          light_lux?: number | null
          longitude?: number | null
          pressure_hpa?: number | null
          session_id?: string
          sort_order?: number
          timestamp?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_trails_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_venue_map: {
        Row: {
          created_at: string
          match_method: string
          session_count: number | null
          session_venue_name: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          match_method: string
          session_count?: number | null
          session_venue_name: string
          venue_id: string
        }
        Update: {
          created_at?: string
          match_method?: string
          session_count?: number | null
          session_venue_name?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_venue_map_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      session_weather_log: {
        Row: {
          cloud_cover_pct: number | null
          id: string
          is_day: boolean | null
          phone_pressure_hpa: number | null
          pressure_msl_hpa: number | null
          rain_mm: number | null
          rejected: boolean
          session_id: string
          sort_order: number
          temperature_c: number | null
          timestamp: string
          wind_direction_deg: number | null
          wind_gusts_kmh: number | null
          wind_speed_kmh: number | null
        }
        ComputedFields: never
        Insert: {
          cloud_cover_pct?: number | null
          id?: string
          is_day?: boolean | null
          phone_pressure_hpa?: number | null
          pressure_msl_hpa?: number | null
          rain_mm?: number | null
          rejected?: boolean
          session_id: string
          sort_order: number
          temperature_c?: number | null
          timestamp: string
          wind_direction_deg?: number | null
          wind_gusts_kmh?: number | null
          wind_speed_kmh?: number | null
        }
        Update: {
          cloud_cover_pct?: number | null
          id?: string
          is_day?: boolean | null
          phone_pressure_hpa?: number | null
          pressure_msl_hpa?: number | null
          rain_mm?: number | null
          rejected?: boolean
          session_id?: string
          sort_order?: number
          temperature_c?: number | null
          timestamp?: string
          wind_direction_deg?: number | null
          wind_gusts_kmh?: number | null
          wind_speed_kmh?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "session_weather_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      share_links: {
        Row: {
          card_snapshot: NonNullable<Json>
          created_at: string
          expires_at: string | null
          group_id: string | null
          link_id: string
          profile_id: string | null
          session_id: string | null
          token: string
          type: string
          view_count: number
        }
        ComputedFields: never
        Insert: {
          card_snapshot: NonNullable<Json>
          created_at?: string
          expires_at?: string | null
          group_id?: string | null
          link_id?: string
          profile_id?: string | null
          session_id?: string | null
          token: string
          type: string
          view_count?: number
        }
        Update: {
          card_snapshot?: NonNullable<Json>
          created_at?: string
          expires_at?: string | null
          group_id?: string | null
          link_id?: string
          profile_id?: string | null
          session_id?: string | null
          token?: string
          type?: string
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "share_links_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "social_groups"
            referencedColumns: ["group_id"]
          },
          {
            foreignKeyName: "share_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "share_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      share_views: {
        Row: {
          id: string
          shared_report_id: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          shared_report_id: string
          viewed_at?: string | null
        }
        Update: {
          id?: string
          shared_report_id?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "share_views_shared_report_id_fkey"
            columns: ["shared_report_id"]
            isOneToOne: false
            referencedRelation: "shared_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_reports: {
        Row: {
          created_at: string | null
          created_by: string
          expires_at: string | null
          id: string
          query_id: string
          share_token: string
          short_url: string | null
          view_count: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by: string
          expires_at?: string | null
          id?: string
          query_id: string
          share_token: string
          short_url?: string | null
          view_count?: number | null
        }
        Update: {
          created_at?: string | null
          created_by?: string
          expires_at?: string | null
          id?: string
          query_id?: string
          share_token?: string
          short_url?: string | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shared_reports_query_id_fkey"
            columns: ["query_id"]
            isOneToOne: false
            referencedRelation: "queries"
            referencedColumns: ["id"]
          },
        ]
      }
      social_cards: {
        Row: {
          card_id: string
          conditions_temp_c: number | null
          conditions_weather: string | null
          conditions_wind: string | null
          created_at: string
          group_id: string | null
          is_deleted: boolean
          is_pinned: boolean
          method: string | null
          n_fish: number
          personal_note: string | null
          photo_url: string | null
          profile_id: string
          session_date: string
          session_id: string | null
          species_breakdown: Json | null
          top_fly_1: string | null
          top_fly_2: string | null
          updated_at: string
          venue_id: string | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          card_id?: string
          conditions_temp_c?: number | null
          conditions_weather?: string | null
          conditions_wind?: string | null
          created_at?: string
          group_id?: string | null
          is_deleted?: boolean
          is_pinned?: boolean
          method?: string | null
          n_fish?: number
          personal_note?: string | null
          photo_url?: string | null
          profile_id: string
          session_date: string
          session_id?: string | null
          species_breakdown?: Json | null
          top_fly_1?: string | null
          top_fly_2?: string | null
          updated_at?: string
          venue_id?: string | null
          venue_name: string
        }
        Update: {
          card_id?: string
          conditions_temp_c?: number | null
          conditions_weather?: string | null
          conditions_wind?: string | null
          created_at?: string
          group_id?: string | null
          is_deleted?: boolean
          is_pinned?: boolean
          method?: string | null
          n_fish?: number
          personal_note?: string | null
          photo_url?: string | null
          profile_id?: string
          session_date?: string
          session_id?: string | null
          species_breakdown?: Json | null
          top_fly_1?: string | null
          top_fly_2?: string | null
          updated_at?: string
          venue_id?: string | null
          venue_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_cards_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "social_groups"
            referencedColumns: ["group_id"]
          },
          {
            foreignKeyName: "social_cards_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "social_cards_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "social_cards_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_cards_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      social_groups: {
        Row: {
          created_at: string
          created_by_profile_id: string
          group_id: string
          invite_code: string | null
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_profile_id: string
          group_id?: string
          invite_code?: string | null
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_profile_id?: string
          group_id?: string
          invite_code?: string | null
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_groups_created_by_profile_id_fkey"
            columns: ["created_by_profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "social_groups_created_by_profile_id_fkey"
            columns: ["created_by_profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      source_venue_map: {
        Row: {
          created_at: string
          is_primary: boolean
          source_id: number
          venue_name: string
          venue_pattern: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_primary?: boolean
          source_id: number
          venue_name: string
          venue_pattern?: string | null
        }
        Update: {
          created_at?: string
          is_primary?: boolean
          source_id?: number
          venue_name?: string
          venue_pattern?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "source_venue_map_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "report_sources"
            referencedColumns: ["source_id"]
          },
        ]
      }
      species_hatch_calendar: {
        Row: {
          hatch_intensity: string | null
          hatch_time_of_day: string | null
          id: number
          month: number
          notes: string | null
          region_id: number | null
          source: string | null
          species_id: number | null
          water_type_id: number | null
        }
        ComputedFields: never
        Insert: {
          hatch_intensity?: string | null
          hatch_time_of_day?: string | null
          id: number
          month: number
          notes?: string | null
          region_id?: number | null
          source?: string | null
          species_id?: number | null
          water_type_id?: number | null
        }
        Update: {
          hatch_intensity?: string | null
          hatch_time_of_day?: string | null
          id?: number
          month?: number
          notes?: string | null
          region_id?: number | null
          source?: string | null
          species_id?: number | null
          water_type_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "species_hatch_calendar_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["region_id"]
          },
          {
            foreignKeyName: "species_hatch_calendar_species_id_fkey"
            columns: ["species_id"]
            isOneToOne: false
            referencedRelation: "fly_species"
            referencedColumns: ["species_id"]
          },
          {
            foreignKeyName: "species_hatch_calendar_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      species_size_profiles: {
        Row: {
          created_at: string
          lw_coefficient_a: number
          lw_exponent_b: number
          notes: string | null
          record_length_cultivated_cm: number | null
          record_length_cultivated_in: number | null
          record_length_natural_cm: number | null
          record_length_natural_in: number | null
          record_notes: string | null
          record_weight_cultivated_kg: number | null
          record_weight_cultivated_lb: number | null
          record_weight_natural_kg: number | null
          record_weight_natural_lb: number | null
          size_profile_id: number
          source: string | null
          species_code: string
          species_name: string
          tolerance_pct: number
          typical_length_max_cm: number | null
          typical_length_max_in: number | null
          typical_length_min_cm: number | null
          typical_length_min_in: number | null
          typical_weight_max_kg: number | null
          typical_weight_max_lb: number | null
          typical_weight_min_kg: number | null
          typical_weight_min_lb: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          lw_coefficient_a: number
          lw_exponent_b: number
          notes?: string | null
          record_length_cultivated_cm?: number | null
          record_length_cultivated_in?: number | null
          record_length_natural_cm?: number | null
          record_length_natural_in?: number | null
          record_notes?: string | null
          record_weight_cultivated_kg?: number | null
          record_weight_cultivated_lb?: number | null
          record_weight_natural_kg?: number | null
          record_weight_natural_lb?: number | null
          size_profile_id?: number
          source?: string | null
          species_code: string
          species_name: string
          tolerance_pct?: number
          typical_length_max_cm?: number | null
          typical_length_max_in?: number | null
          typical_length_min_cm?: number | null
          typical_length_min_in?: number | null
          typical_weight_max_kg?: number | null
          typical_weight_max_lb?: number | null
          typical_weight_min_kg?: number | null
          typical_weight_min_lb?: number | null
        }
        Update: {
          created_at?: string
          lw_coefficient_a?: number
          lw_exponent_b?: number
          notes?: string | null
          record_length_cultivated_cm?: number | null
          record_length_cultivated_in?: number | null
          record_length_natural_cm?: number | null
          record_length_natural_in?: number | null
          record_notes?: string | null
          record_weight_cultivated_kg?: number | null
          record_weight_cultivated_lb?: number | null
          record_weight_natural_kg?: number | null
          record_weight_natural_lb?: number | null
          size_profile_id?: number
          source?: string | null
          species_code?: string
          species_name?: string
          tolerance_pct?: number
          typical_length_max_cm?: number | null
          typical_length_max_in?: number | null
          typical_length_min_cm?: number | null
          typical_length_min_in?: number | null
          typical_weight_max_kg?: number | null
          typical_weight_max_lb?: number | null
          typical_weight_min_kg?: number | null
          typical_weight_min_lb?: number | null
        }
        Relationships: []
      }
      station_registry: {
        Row: {
          data_end_date: string | null
          data_start_date: string | null
          flood_mon_id: string | null
          has_flow: boolean | null
          has_level: boolean | null
          has_wq: boolean | null
          hydrology_id: string | null
          last_fetched: string | null
          latitude: number | null
          longitude: number | null
          nrw_parameter_ids: Json | null
          nrw_station_id: string | null
          raw_id: string
          river_name: string | null
          source: string
          station_id: string
          station_name: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          data_end_date?: string | null
          data_start_date?: string | null
          flood_mon_id?: string | null
          has_flow?: boolean | null
          has_level?: boolean | null
          has_wq?: boolean | null
          hydrology_id?: string | null
          last_fetched?: string | null
          latitude?: number | null
          longitude?: number | null
          nrw_parameter_ids?: Json | null
          nrw_station_id?: string | null
          raw_id: string
          river_name?: string | null
          source: string
          station_id: string
          station_name?: string | null
          status?: string | null
        }
        Update: {
          data_end_date?: string | null
          data_start_date?: string | null
          flood_mon_id?: string | null
          has_flow?: boolean | null
          has_level?: boolean | null
          has_wq?: boolean | null
          hydrology_id?: string | null
          last_fetched?: string | null
          latitude?: number | null
          longitude?: number | null
          nrw_parameter_ids?: Json | null
          nrw_station_id?: string | null
          raw_id?: string
          river_name?: string | null
          source?: string
          station_id?: string
          station_name?: string | null
          status?: string | null
        }
        Relationships: []
      }
      stillwater_advice_confidence: {
        Row: {
          confidence_tier: string | null
          data_volume_score: number | null
          fly_coverage_score: number | null
          n_sessions: number | null
          overall_confidence: number | null
          seasonal_spread_score: number | null
          temporal_coverage_score: number | null
          venue_id: string
          venue_name: string
          weather_coverage_score: number | null
        }
        ComputedFields: never
        Insert: {
          confidence_tier?: string | null
          data_volume_score?: number | null
          fly_coverage_score?: number | null
          n_sessions?: number | null
          overall_confidence?: number | null
          seasonal_spread_score?: number | null
          temporal_coverage_score?: number | null
          venue_id: string
          venue_name: string
          weather_coverage_score?: number | null
        }
        Update: {
          confidence_tier?: string | null
          data_volume_score?: number | null
          fly_coverage_score?: number | null
          n_sessions?: number | null
          overall_confidence?: number | null
          seasonal_spread_score?: number | null
          temporal_coverage_score?: number | null
          venue_id?: string
          venue_name?: string
          weather_coverage_score?: number | null
        }
        Relationships: []
      }
      stillwater_condition_modifiers: {
        Row: {
          baseline: number | null
          catch_rate: number | null
          condition: string
          modifier: number | null
          n_sessions: number | null
          source: string | null
          venue_id: string
          venue_name: string
          venue_type: string | null
        }
        ComputedFields: never
        Insert: {
          baseline?: number | null
          catch_rate?: number | null
          condition: string
          modifier?: number | null
          n_sessions?: number | null
          source?: string | null
          venue_id: string
          venue_name: string
          venue_type?: string | null
        }
        Update: {
          baseline?: number | null
          catch_rate?: number | null
          condition?: string
          modifier?: number | null
          n_sessions?: number | null
          source?: string | null
          venue_id?: string
          venue_name?: string
          venue_type?: string | null
        }
        Relationships: []
      }
      stillwater_fly_rankings: {
        Row: {
          catch_per_event: number | null
          fly_canonical: string
          id: number
          n_events: number | null
          rank: number | null
          source: string | null
          total_fish: number | null
          venue_id: string
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          catch_per_event?: number | null
          fly_canonical: string
          id?: number
          n_events?: number | null
          rank?: number | null
          source?: string | null
          total_fish?: number | null
          venue_id: string
          venue_name?: string | null
        }
        Update: {
          catch_per_event?: number | null
          fly_canonical?: string
          id?: number
          n_events?: number | null
          rank?: number | null
          source?: string | null
          total_fish?: number | null
          venue_id?: string
          venue_name?: string | null
        }
        Relationships: []
      }
      stillwater_fly_recommendations: {
        Row: {
          confidence_n: number | null
          fly_1: string | null
          fly_2: string | null
          fly_3: string | null
          month: number
          recommended_style: string | null
          source: string | null
          venue_id: string
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          confidence_n?: number | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          month: number
          recommended_style?: string | null
          source?: string | null
          venue_id: string
          venue_name: string
        }
        Update: {
          confidence_n?: number | null
          fly_1?: string | null
          fly_2?: string | null
          fly_3?: string | null
          month?: number
          recommended_style?: string | null
          source?: string | null
          venue_id?: string
          venue_name?: string
        }
        Relationships: []
      }
      stillwater_seasonal_baselines: {
        Row: {
          blank_rate: number | null
          mean_fish: number | null
          month: number
          n_sessions: number | null
          venue_id: string
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          blank_rate?: number | null
          mean_fish?: number | null
          month: number
          n_sessions?: number | null
          venue_id: string
          venue_name: string
        }
        Update: {
          blank_rate?: number | null
          mean_fish?: number | null
          month?: number
          n_sessions?: number | null
          venue_id?: string
          venue_name?: string
        }
        Relationships: []
      }
      stillwater_venue_profiles: {
        Row: {
          area: string | null
          blank_rate: number | null
          date_max: string | null
          date_min: string | null
          lat: number | null
          lng: number | null
          mean_fish: number | null
          n_anglers: number | null
          n_sessions: number | null
          peak_month: number | null
          venue_id: string
          venue_name: string
          venue_type: string | null
          weather_coverage_pct: number | null
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          blank_rate?: number | null
          date_max?: string | null
          date_min?: string | null
          lat?: number | null
          lng?: number | null
          mean_fish?: number | null
          n_anglers?: number | null
          n_sessions?: number | null
          peak_month?: number | null
          venue_id: string
          venue_name: string
          venue_type?: string | null
          weather_coverage_pct?: number | null
        }
        Update: {
          area?: string | null
          blank_rate?: number | null
          date_max?: string | null
          date_min?: string | null
          lat?: number | null
          lng?: number | null
          mean_fish?: number | null
          n_anglers?: number | null
          n_sessions?: number | null
          peak_month?: number | null
          venue_id?: string
          venue_name?: string
          venue_type?: string | null
          weather_coverage_pct?: number | null
        }
        Relationships: []
      }
      stocking_events: {
        Row: {
          avg_weight_lb: number
          cost_estimate: number | null
          cost_total: number | null
          created_at: string
          created_by: string
          date_stocked: string
          distribution_points: Json | null
          distribution_summary: string | null
          ea_permit_ref: string | null
          id: string
          notes: string | null
          quantity: number
          size_band: string | null
          species: string
          supplier_id: string | null
          supplier_name: string | null
          triploid: boolean
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          avg_weight_lb: number
          cost_estimate?: number | null
          cost_total?: number | null
          created_at?: string
          created_by: string
          date_stocked: string
          distribution_points?: Json | null
          distribution_summary?: string | null
          ea_permit_ref?: string | null
          id?: string
          notes?: string | null
          quantity: number
          size_band?: never
          species: string
          supplier_id?: string | null
          supplier_name?: string | null
          triploid?: boolean
          updated_at?: string
          venue_id: string
        }
        Update: {
          avg_weight_lb?: number
          cost_estimate?: number | null
          cost_total?: number | null
          created_at?: string
          created_by?: string
          date_stocked?: string
          distribution_points?: Json | null
          distribution_summary?: string | null
          ea_permit_ref?: string | null
          id?: string
          notes?: string | null
          quantity?: number
          size_band?: never
          species?: string
          supplier_id?: string | null
          supplier_name?: string | null
          triploid?: boolean
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stocking_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "fishery_managers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocking_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      stocking_records: {
        Row: {
          avg_weight_lb: number | null
          confidence: number | null
          created_at: string
          date_precision: string | null
          extraction_method: string | null
          id: number
          notes: string | null
          quantity: number | null
          season_total: number | null
          source_report_rowid: number | null
          species: string
          stocking_date: string | null
          supplier: string | null
          venue_id: string | null
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          avg_weight_lb?: number | null
          confidence?: number | null
          created_at?: string
          date_precision?: string | null
          extraction_method?: string | null
          id?: number
          notes?: string | null
          quantity?: number | null
          season_total?: number | null
          source_report_rowid?: number | null
          species?: string
          stocking_date?: string | null
          supplier?: string | null
          venue_id?: string | null
          venue_name: string
        }
        Update: {
          avg_weight_lb?: number | null
          confidence?: number | null
          created_at?: string
          date_precision?: string | null
          extraction_method?: string | null
          id?: number
          notes?: string | null
          quantity?: number | null
          season_total?: number | null
          source_report_rowid?: number | null
          species?: string
          stocking_date?: string | null
          supplier?: string | null
          venue_id?: string | null
          venue_name?: string
        }
        Relationships: []
      }
      sync_probe: {
        Row: {
          grp: string | null
          k: string
          v: string | null
        }
        ComputedFields: never
        Insert: {
          grp?: string | null
          k: string
          v?: string | null
        }
        Update: {
          grp?: string | null
          k?: string
          v?: string | null
        }
        Relationships: []
      }
      sync_runs: {
        Row: {
          deleted: number | null
          error: string | null
          expected_rows: number | null
          finished_at: string | null
          inserted: number | null
          run_id: string
          staged_deletes: number | null
          staged_upserts: number | null
          started_at: string
          status: string
          table_name: string
          updated: number | null
          would_delete: number | null
        }
        ComputedFields: never
        Insert: {
          deleted?: number | null
          error?: string | null
          expected_rows?: number | null
          finished_at?: string | null
          inserted?: number | null
          run_id?: string
          staged_deletes?: number | null
          staged_upserts?: number | null
          started_at?: string
          status?: string
          table_name: string
          updated?: number | null
          would_delete?: number | null
        }
        Update: {
          deleted?: number | null
          error?: string | null
          expected_rows?: number | null
          finished_at?: string | null
          inserted?: number | null
          run_id?: string
          staged_deletes?: number | null
          staged_upserts?: number | null
          started_at?: string
          status?: string
          table_name?: string
          updated?: number | null
          would_delete?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sync_runs_table_name_fkey"
            columns: ["table_name"]
            isOneToOne: false
            referencedRelation: "sync_targets"
            referencedColumns: ["table_name"]
          },
        ]
      }
      sync_staging: {
        Row: {
          op: string
          row: NonNullable<Json>
          run_id: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          op: string
          row: NonNullable<Json>
          run_id: string
          seq?: never
        }
        Update: {
          op?: string
          row?: NonNullable<Json>
          run_id?: string
          seq?: never
        }
        Relationships: [
          {
            foreignKeyName: "sync_staging_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "sync_runs"
            referencedColumns: ["run_id"]
          },
        ]
      }
      sync_targets: {
        Row: {
          allow_delete: boolean
          key_columns: string[]
          mode: string
          registered_at: string
          scope: Json | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          allow_delete?: boolean
          key_columns: string[]
          mode: string
          registered_at?: string
          scope?: Json | null
          table_name: string
        }
        Update: {
          allow_delete?: boolean
          key_columns?: string[]
          mode?: string
          registered_at?: string
          scope?: Json | null
          table_name?: string
        }
        Relationships: []
      }
      test_fixtures: {
        Row: {
          agent: string
          id: string
          kind: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          agent: string
          id: string
          kind: string
          note?: string | null
        }
        Update: {
          agent?: string
          id?: string
          kind?: string
          note?: string | null
        }
        Relationships: []
      }
      tippets: {
        Row: {
          active: boolean
          brand: string | null
          breaking_strain_lb: number | null
          created_at: string | null
          diameter_mm: number | null
          id: number
          material: string | null
          max_rod_weight: number
          min_rod_weight: number
          order_hint: number
          spool_length_m: number | null
          strength: number | null
          typical_use: string | null
          unit: string | null
          x_rating: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          brand?: string | null
          breaking_strain_lb?: number | null
          created_at?: string | null
          diameter_mm?: number | null
          id?: never
          material?: string | null
          max_rod_weight?: number
          min_rod_weight?: number
          order_hint?: number
          spool_length_m?: number | null
          strength?: number | null
          typical_use?: string | null
          unit?: string | null
          x_rating?: string | null
        }
        Update: {
          active?: boolean
          brand?: string | null
          breaking_strain_lb?: number | null
          created_at?: string | null
          diameter_mm?: number | null
          id?: never
          material?: string | null
          max_rod_weight?: number
          min_rod_weight?: number
          order_hint?: number
          spool_length_m?: number | null
          strength?: number | null
          typical_use?: string | null
          unit?: string | null
          x_rating?: string | null
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          block_id: string
          blocked_profile_id: string
          blocker_profile_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          block_id?: string
          blocked_profile_id: string
          blocker_profile_id: string
          created_at?: string
        }
        Update: {
          block_id?: string
          blocked_profile_id?: string
          blocker_profile_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_profile_id_fkey"
            columns: ["blocked_profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_blocks_blocked_profile_id_fkey"
            columns: ["blocked_profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_profile_id_fkey"
            columns: ["blocker_profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_profile_id_fkey"
            columns: ["blocker_profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          confirm_mode: string
          default_outcome: string
          default_retrieve: string | null
          default_species_river: string
          default_species_stillwater: string
          hide_edit_sync_warning: boolean
          share_diary_for_advice: boolean
          size_mode: string
          size_unit: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirm_mode?: string
          default_outcome?: string
          default_retrieve?: string | null
          default_species_river?: string
          default_species_stillwater?: string
          hide_edit_sync_warning?: boolean
          share_diary_for_advice?: boolean
          size_mode?: string
          size_unit?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          confirm_mode?: string
          default_outcome?: string
          default_retrieve?: string | null
          default_species_river?: string
          default_species_stillwater?: string
          hide_edit_sync_warning?: boolean
          share_diary_for_advice?: boolean
          size_mode?: string
          size_unit?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_presets: {
        Row: {
          created_at: string
          id: string
          include_flies: boolean
          last_used_at: string
          name: string
          rod: NonNullable<Json>
          updated_at: string
          user_id: string
          water_type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          include_flies?: boolean
          last_used_at?: string
          name: string
          rod: NonNullable<Json>
          updated_at?: string
          user_id: string
          water_type?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          include_flies?: boolean
          last_used_at?: string
          name?: string
          rod?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          water_type?: string | null
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          angler_id: string | null
          avatar_url: string | null
          bio: string | null
          coach_banner_dismissed: boolean
          coach_stage: string
          confirm_delete_enabled: boolean
          created_at: string | null
          default_keep_limit: number | null
          default_leader_id: number | null
          default_line: string | null
          default_line_profile: string | null
          default_rod_length_ft: number | null
          default_rod_weight: number | null
          default_size_mode: string | null
          default_size_units: string | null
          default_tippet_strength_unit: string | null
          display_name: string
          home_venue_id: string | null
          id: string
          location: string | null
          mobile_number: string | null
          mobile_verified: boolean | null
          notification_push_token: string | null
          notify_group_post: boolean
          notify_notable_fish: boolean
          notify_platform_record: boolean
          notify_venue_card: boolean
          profile_id: string
          river_default_line: string | null
          river_default_rod_weight: number | null
          river_default_species: string | null
          stillwater_default_line: string | null
          stillwater_default_rod_weight: number | null
          stillwater_default_species: string | null
          two_factor_enabled: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          angler_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          coach_banner_dismissed?: boolean
          coach_stage?: string
          confirm_delete_enabled?: boolean
          created_at?: string | null
          default_keep_limit?: number | null
          default_leader_id?: number | null
          default_line?: string | null
          default_line_profile?: string | null
          default_rod_length_ft?: number | null
          default_rod_weight?: number | null
          default_size_mode?: string | null
          default_size_units?: string | null
          default_tippet_strength_unit?: string | null
          display_name?: string
          home_venue_id?: string | null
          id: string
          location?: string | null
          mobile_number?: string | null
          mobile_verified?: boolean | null
          notification_push_token?: string | null
          notify_group_post?: boolean
          notify_notable_fish?: boolean
          notify_platform_record?: boolean
          notify_venue_card?: boolean
          profile_id?: string
          river_default_line?: string | null
          river_default_rod_weight?: number | null
          river_default_species?: string | null
          stillwater_default_line?: string | null
          stillwater_default_rod_weight?: number | null
          stillwater_default_species?: string | null
          two_factor_enabled?: boolean | null
          updated_at?: string
        }
        Update: {
          angler_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          coach_banner_dismissed?: boolean
          coach_stage?: string
          confirm_delete_enabled?: boolean
          created_at?: string | null
          default_keep_limit?: number | null
          default_leader_id?: number | null
          default_line?: string | null
          default_line_profile?: string | null
          default_rod_length_ft?: number | null
          default_rod_weight?: number | null
          default_size_mode?: string | null
          default_size_units?: string | null
          default_tippet_strength_unit?: string | null
          display_name?: string
          home_venue_id?: string | null
          id?: string
          location?: string | null
          mobile_number?: string | null
          mobile_verified?: boolean | null
          notification_push_token?: string | null
          notify_group_post?: boolean
          notify_notable_fish?: boolean
          notify_platform_record?: boolean
          notify_venue_card?: boolean
          profile_id?: string
          river_default_line?: string | null
          river_default_rod_weight?: number | null
          river_default_species?: string | null
          stillwater_default_line?: string | null
          stillwater_default_rod_weight?: number | null
          stillwater_default_species?: string | null
          two_factor_enabled?: boolean | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_angler_id_fkey"
            columns: ["angler_id"]
            isOneToOne: false
            referencedRelation: "angler_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_profiles_home_venue_id_fkey"
            columns: ["home_venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      user_queries: {
        Row: {
          answer_chips: Json | null
          answer_narrative: string | null
          applied_at: string | null
          cached_until: string | null
          confidence: string | null
          created_at: string
          grounding: Json | null
          model: string | null
          query_id: string
          question: string
          session_id: string | null
          surface: string
          updated_at: string
          user_id: string
          venue_id: string | null
          venue_name: string | null
          weather_snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          answer_chips?: Json | null
          answer_narrative?: string | null
          applied_at?: string | null
          cached_until?: string | null
          confidence?: string | null
          created_at?: string
          grounding?: Json | null
          model?: string | null
          query_id?: string
          question: string
          session_id?: string | null
          surface?: string
          updated_at?: string
          user_id: string
          venue_id?: string | null
          venue_name?: string | null
          weather_snapshot?: Json | null
        }
        Update: {
          answer_chips?: Json | null
          answer_narrative?: string | null
          applied_at?: string | null
          cached_until?: string | null
          confidence?: string | null
          created_at?: string
          grounding?: Json | null
          model?: string | null
          query_id?: string
          question?: string
          session_id?: string | null
          surface?: string
          updated_at?: string
          user_id?: string
          venue_id?: string | null
          venue_name?: string | null
          weather_snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "user_queries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "fishing_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_rod_setups: {
        Row: {
          created_at: string | null
          default_flies: Json | null
          depth_zone: string | null
          id: string
          last_used_at: string | null
          line_type: string | null
          name: string
          retrieve: string | null
          rig: string | null
          rod_name: string | null
          style: string | null
          updated_at: string | null
          usage_count: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          default_flies?: Json | null
          depth_zone?: string | null
          id?: string
          last_used_at?: string | null
          line_type?: string | null
          name: string
          retrieve?: string | null
          rig?: string | null
          rod_name?: string | null
          style?: string | null
          updated_at?: string | null
          usage_count?: number | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          default_flies?: Json | null
          depth_zone?: string | null
          id?: string
          last_used_at?: string | null
          line_type?: string | null
          name?: string
          retrieve?: string | null
          rig?: string | null
          rod_name?: string | null
          style?: string | null
          updated_at?: string | null
          usage_count?: number | null
          user_id?: string
        }
        Relationships: []
      }
      user_venue_favourites: {
        Row: {
          created_at: string
          id: string
          user_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id: string
          venue_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_venue_favourites_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      user_venue_history: {
        Row: {
          action: string
          created_at: string
          id: string
          user_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          created_at?: string
          id?: string
          user_id: string
          venue_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_venue_history_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      user_venue_submissions: {
        Row: {
          admin_notes: string | null
          created_at: string
          id: string
          reviewed_at: string | null
          status: string
          submitted_county: string | null
          submitted_latitude: number | null
          submitted_longitude: number | null
          submitted_name: string
          submitted_postcode: string | null
          submitted_water_type: string
          user_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          created_at?: string
          id?: string
          reviewed_at?: string | null
          status?: string
          submitted_county?: string | null
          submitted_latitude?: number | null
          submitted_longitude?: number | null
          submitted_name: string
          submitted_postcode?: string | null
          submitted_water_type: string
          user_id: string
          venue_id: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          id?: string
          reviewed_at?: string | null
          status?: string
          submitted_county?: string | null
          submitted_latitude?: number | null
          submitted_longitude?: number | null
          submitted_name?: string
          submitted_postcode?: string | null
          submitted_water_type?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_venue_submissions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      venue_affiliations: {
        Row: {
          affiliation_id: string
          is_welcome_back_pending: boolean
          joined_at: string
          lapsed_at: string | null
          last_session_at: string | null
          opted_out_at: string | null
          profile_id: string
          status: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          affiliation_id?: string
          is_welcome_back_pending?: boolean
          joined_at?: string
          lapsed_at?: string | null
          last_session_at?: string | null
          opted_out_at?: string | null
          profile_id: string
          status?: string
          venue_id: string
        }
        Update: {
          affiliation_id?: string
          is_welcome_back_pending?: boolean
          joined_at?: string
          lapsed_at?: string | null
          last_session_at?: string | null
          opted_out_at?: string | null
          profile_id?: string
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_affiliations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "venue_affiliations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "venue_affiliations_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      venue_catch_points: {
        Row: {
          built_at: string
          depth_zone: string | null
          fly_name: string | null
          fly_size: number | null
          latitude: number
          line_type: string | null
          longitude: number
          method: string | null
          month: number
          point_key: string
          retrieve: string | null
          species: string | null
          venue_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          built_at: string
          depth_zone?: string | null
          fly_name?: string | null
          fly_size?: number | null
          latitude: number
          line_type?: string | null
          longitude: number
          method?: string | null
          month: number
          point_key: string
          retrieve?: string | null
          species?: string | null
          venue_id: string
          year: number
        }
        Update: {
          built_at?: string
          depth_zone?: string | null
          fly_name?: string | null
          fly_size?: number | null
          latitude?: number
          line_type?: string | null
          longitude?: number
          method?: string | null
          month?: number
          point_key?: string
          retrieve?: string | null
          species?: string | null
          venue_id?: string
          year?: number
        }
        Relationships: []
      }
      venue_catch_times: {
        Row: {
          built_at: string
          hour_local: number
          month: number
          n_catches: number
          n_diary: number
          n_passport: number
          n_sessions: number
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          built_at: string
          hour_local: number
          month: number
          n_catches: number
          n_diary: number
          n_passport: number
          n_sessions: number
          venue_id: string
        }
        Update: {
          built_at?: string
          hour_local?: number
          month?: number
          n_catches?: number
          n_diary?: number
          n_passport?: number
          n_sessions?: number
          venue_id?: string
        }
        Relationships: []
      }
      venue_clubs: {
        Row: {
          archetype: string | null
          atoms: number | null
          canonical_name: string | null
          id: number
          latitude: number | null
          longitude: number | null
          parent_canonical_name: string | null
          parent_master_venue_id: string | null
          region: string | null
        }
        ComputedFields: never
        Insert: {
          archetype?: string | null
          atoms?: number | null
          canonical_name?: string | null
          id?: number
          latitude?: number | null
          longitude?: number | null
          parent_canonical_name?: string | null
          parent_master_venue_id?: string | null
          region?: string | null
        }
        Update: {
          archetype?: string | null
          atoms?: number | null
          canonical_name?: string | null
          id?: number
          latitude?: number | null
          longitude?: number | null
          parent_canonical_name?: string | null
          parent_master_venue_id?: string | null
          region?: string | null
        }
        Relationships: []
      }
      venue_correlations: {
        Row: {
          correlation: number | null
          fly_overlap_jaccard: number | null
          last_updated: string
          metric: string
          notes: string | null
          venue_a: string
          venue_b: string
        }
        ComputedFields: never
        Insert: {
          correlation?: number | null
          fly_overlap_jaccard?: number | null
          last_updated: string
          metric?: string
          notes?: string | null
          venue_a: string
          venue_b: string
        }
        Update: {
          correlation?: number | null
          fly_overlap_jaccard?: number | null
          last_updated?: string
          metric?: string
          notes?: string | null
          venue_a?: string
          venue_b?: string
        }
        Relationships: []
      }
      venue_daily_cards: {
        Row: {
          best_fish_length_cm: number | null
          best_fish_length_in: number | null
          best_fish_species: string | null
          best_fish_weight_kg: number | null
          best_fish_weight_lb: number | null
          card_date: string
          conditions_temp_c: number | null
          conditions_weather: string | null
          conditions_wind: string | null
          daily_card_id: string
          dominant_method: string | null
          generated_at: string
          has_leaderboard_event: boolean
          leaderboard_summary: string | null
          n_sessions: number
          narrative: string
          rod_average: number | null
          top_fly_1: string | null
          top_fly_2: string | null
          top_fly_3: string | null
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          best_fish_length_cm?: number | null
          best_fish_length_in?: number | null
          best_fish_species?: string | null
          best_fish_weight_kg?: number | null
          best_fish_weight_lb?: number | null
          card_date: string
          conditions_temp_c?: number | null
          conditions_weather?: string | null
          conditions_wind?: string | null
          daily_card_id?: string
          dominant_method?: string | null
          generated_at?: string
          has_leaderboard_event?: boolean
          leaderboard_summary?: string | null
          n_sessions?: number
          narrative: string
          rod_average?: number | null
          top_fly_1?: string | null
          top_fly_2?: string | null
          top_fly_3?: string | null
          venue_id: string
        }
        Update: {
          best_fish_length_cm?: number | null
          best_fish_length_in?: number | null
          best_fish_species?: string | null
          best_fish_weight_kg?: number | null
          best_fish_weight_lb?: number | null
          card_date?: string
          conditions_temp_c?: number | null
          conditions_weather?: string | null
          conditions_wind?: string | null
          daily_card_id?: string
          dominant_method?: string | null
          generated_at?: string
          has_leaderboard_event?: boolean
          leaderboard_summary?: string | null
          n_sessions?: number
          narrative?: string
          rod_average?: number | null
          top_fly_1?: string | null
          top_fly_2?: string | null
          top_fly_3?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_daily_cards_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      venue_depth_retrieve: {
        Row: {
          built_at: string
          depth_zone: string
          line_type: string
          month: number
          n_catches: number
          n_sessions: number
          retrieve: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          built_at: string
          depth_zone: string
          line_type: string
          month: number
          n_catches: number
          n_sessions: number
          retrieve: string
          venue_id: string
        }
        Update: {
          built_at?: string
          depth_zone?: string
          line_type?: string
          month?: number
          n_catches?: number
          n_sessions?: number
          retrieve?: string
          venue_id?: string
        }
        Relationships: []
      }
      venue_email_searches: {
        Row: {
          completed_at: string | null
          email_found: string | null
          root_url: string | null
          search_id: string
          searched_at: string
          session_id: string
          status: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          email_found?: string | null
          root_url?: string | null
          search_id?: string
          searched_at?: string
          session_id: string
          status?: string
          venue_id: string
        }
        Update: {
          completed_at?: string | null
          email_found?: string | null
          root_url?: string | null
          search_id?: string
          searched_at?: string
          session_id?: string
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_email_searches_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      venue_merge_log: {
        Row: {
          action: string
          details: NonNullable<Json>
          done_at: string
          from_name: string | null
          from_venue_id: string
          id: number
          to_venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          details: NonNullable<Json>
          done_at?: string
          from_name?: string | null
          from_venue_id: string
          id?: never
          to_venue_id?: string | null
        }
        Update: {
          action?: string
          details?: NonNullable<Json>
          done_at?: string
          from_name?: string | null
          from_venue_id?: string
          id?: never
          to_venue_id?: string | null
        }
        Relationships: []
      }
      venue_metadata: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          latitude: number
          longitude: number
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          latitude: number
          longitude: number
          name: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          latitude?: number
          longitude?: number
          name?: string
        }
        Relationships: []
      }
      venue_outreach: {
        Row: {
          created_at: string
          email_source: string
          email_to: string
          error_message: string | null
          outreach_id: string
          sent_at: string | null
          session_id: string
          status: string
          user_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_source: string
          email_to: string
          error_message?: string | null
          outreach_id?: string
          sent_at?: string | null
          session_id: string
          status?: string
          user_id: string
          venue_id: string
        }
        Update: {
          created_at?: string
          email_source?: string
          email_to?: string
          error_message?: string | null
          outreach_id?: string
          sent_at?: string | null
          session_id?: string
          status?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_outreach_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues_new"
            referencedColumns: ["venue_id"]
          },
        ]
      }
      venue_preferences: {
        Row: {
          created_at: string
          pref_id: string
          prefs: NonNullable<Json>
          updated_at: string
          user_id: string
          venue_id: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          pref_id?: string
          prefs?: NonNullable<Json>
          updated_at?: string
          user_id: string
          venue_id?: string | null
          venue_name?: string | null
        }
        Update: {
          created_at?: string
          pref_id?: string
          prefs?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          venue_id?: string | null
          venue_name?: string | null
        }
        Relationships: []
      }
      venue_profiles: {
        Row: {
          character_notes: string | null
          cross_venue_rule: string
          cross_venue_warnings: string | null
          data_quality_flag: string
          date_range_end: string | null
          date_range_start: string | null
          flies_recall_at5: number | null
          last_updated: string
          methods_recall_at4: number | null
          region: string
          report_count: number
          rod_avg_mean: number | null
          rod_avg_std: number | null
          rod_mae: number | null
          rod_mae_ci_hi: number | null
          rod_mae_ci_lo: number | null
          season_close_date: string | null
          season_open_date: string | null
          seasonal_pattern_json: string | null
          spots_recall_at4: number | null
          temp_correlation: number | null
          venue: string
        }
        ComputedFields: never
        Insert: {
          character_notes?: string | null
          cross_venue_rule?: string
          cross_venue_warnings?: string | null
          data_quality_flag?: string
          date_range_end?: string | null
          date_range_start?: string | null
          flies_recall_at5?: number | null
          last_updated: string
          methods_recall_at4?: number | null
          region: string
          report_count: number
          rod_avg_mean?: number | null
          rod_avg_std?: number | null
          rod_mae?: number | null
          rod_mae_ci_hi?: number | null
          rod_mae_ci_lo?: number | null
          season_close_date?: string | null
          season_open_date?: string | null
          seasonal_pattern_json?: string | null
          spots_recall_at4?: number | null
          temp_correlation?: number | null
          venue: string
        }
        Update: {
          character_notes?: string | null
          cross_venue_rule?: string
          cross_venue_warnings?: string | null
          data_quality_flag?: string
          date_range_end?: string | null
          date_range_start?: string | null
          flies_recall_at5?: number | null
          last_updated?: string
          methods_recall_at4?: number | null
          region?: string
          report_count?: number
          rod_avg_mean?: number | null
          rod_avg_std?: number | null
          rod_mae?: number | null
          rod_mae_ci_hi?: number | null
          rod_mae_ci_lo?: number | null
          season_close_date?: string | null
          season_open_date?: string | null
          seasonal_pattern_json?: string | null
          spots_recall_at4?: number | null
          temp_correlation?: number | null
          venue?: string
        }
        Relationships: []
      }
      venue_slices: {
        Row: {
          advice: Json | null
          slice: NonNullable<Json>
          slice_built_at: string | null
          updated_at: string | null
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          advice?: Json | null
          slice: NonNullable<Json>
          slice_built_at?: string | null
          updated_at?: string | null
          venue_id: string
        }
        Update: {
          advice?: Json | null
          slice?: NonNullable<Json>
          slice_built_at?: string | null
          updated_at?: string | null
          venue_id?: string
        }
        Relationships: []
      }
      venue_slices_cache: {
        Row: {
          archetype: string | null
          atom_count: number | null
          generated_at: string
          id: number
          slice_json: NonNullable<Json>
          slice_text: string | null
          venue_id: string | null
          venue_name: string
          water_type: string | null
        }
        ComputedFields: never
        Insert: {
          archetype?: string | null
          atom_count?: number | null
          generated_at: string
          id?: number
          slice_json: NonNullable<Json>
          slice_text?: string | null
          venue_id?: string | null
          venue_name: string
          water_type?: string | null
        }
        Update: {
          archetype?: string | null
          atom_count?: number | null
          generated_at?: string
          id?: number
          slice_json?: NonNullable<Json>
          slice_text?: string | null
          venue_id?: string | null
          venue_name?: string
          water_type?: string | null
        }
        Relationships: []
      }
      venue_spots: {
        Row: {
          access_type: string | null
          latitude: number | null
          longitude: number | null
          notes: string | null
          spot_id: number
          spot_name: string
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          access_type?: string | null
          latitude?: number | null
          longitude?: number | null
          notes?: string | null
          spot_id: number
          spot_name: string
          venue_name: string
        }
        Update: {
          access_type?: string | null
          latitude?: number | null
          longitude?: number | null
          notes?: string | null
          spot_id?: number
          spot_name?: string
          venue_name?: string
        }
        Relationships: []
      }
      venue_station_map: {
        Row: {
          data_type: string
          distance_km: number | null
          match_type: string | null
          station_id: string
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          data_type: string
          distance_km?: number | null
          match_type?: string | null
          station_id: string
          venue_name: string
        }
        Update: {
          data_type?: string
          distance_km?: number | null
          match_type?: string | null
          station_id?: string
          venue_name?: string
        }
        Relationships: []
      }
      venue_stats: {
        Row: {
          diary_date_range: string | null
          mean_catch_rate: number | null
          mean_fish_per_hour: number | null
          report_date_range: string | null
          total_anglers: number
          total_diary_sessions: number
          total_reports: number
          total_sessions: number
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          diary_date_range?: string | null
          mean_catch_rate?: number | null
          mean_fish_per_hour?: number | null
          report_date_range?: string | null
          total_anglers?: number
          total_diary_sessions?: number
          total_reports?: number
          total_sessions?: number
          updated_at?: string
          venue_id: string
        }
        Update: {
          diary_date_range?: string | null
          mean_catch_rate?: number | null
          mean_fish_per_hour?: number | null
          report_date_range?: string | null
          total_anglers?: number
          total_diary_sessions?: number
          total_reports?: number
          total_sessions?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: []
      }
      venues: {
        Row: {
          id: number
          latitude: number | null
          location: string | null
          longitude: number | null
        }
        ComputedFields: never
        Insert: {
          id?: never
          latitude?: number | null
          location?: string | null
          longitude?: number | null
        }
        Update: {
          id?: never
          latitude?: number | null
          location?: string | null
          longitude?: number | null
        }
        Relationships: []
      }
      venues_new: {
        Row: {
          acreage: number | null
          address: string | null
          aliases: Json | null
          archetype: string | null
          contact_email: string | null
          contact_email_source: string | null
          country: string
          county: string | null
          created_at: string
          display_context: string | null
          email: string | null
          enriched_at: string | null
          enrichment_confidence: string | null
          enrichment_source: string | null
          facebook_url: string | null
          full_name: string
          group_id: string | null
          has_diary: boolean
          has_passport: boolean
          has_reports: boolean
          is_active: boolean
          is_club: boolean | null
          is_day_ticket: boolean | null
          is_private: boolean | null
          is_searchable: boolean
          is_season: boolean | null
          is_syndicate: boolean | null
          last_crawled: string | null
          last_successful_crawl: string | null
          latitude: number | null
          level: string
          longitude: number | null
          name: string
          parent_id: string | null
          phone: string | null
          platform_type: string | null
          postcode: string | null
          region_id: number
          report_submission_form_url: string | null
          river_name: string | null
          root_url: string | null
          search_text: string
          season_end_month: number | null
          season_start_month: number | null
          section_profile_id: string | null
          session_count: number
          source: string | null
          source_id: string | null
          stillwater_profile_id: string | null
          stillwater_size_class: string | null
          updated_at: string
          venue_id: string
          water_type_id: number
          website: string | null
        }
        ComputedFields: never
        Insert: {
          acreage?: number | null
          address?: string | null
          aliases?: Json | null
          archetype?: string | null
          contact_email?: string | null
          contact_email_source?: string | null
          country?: string
          county?: string | null
          created_at?: string
          display_context?: string | null
          email?: string | null
          enriched_at?: string | null
          enrichment_confidence?: string | null
          enrichment_source?: string | null
          facebook_url?: string | null
          full_name: string
          group_id?: string | null
          has_diary?: boolean
          has_passport?: boolean
          has_reports?: boolean
          is_active?: boolean
          is_club?: boolean | null
          is_day_ticket?: boolean | null
          is_private?: boolean | null
          is_searchable?: boolean
          is_season?: boolean | null
          is_syndicate?: boolean | null
          last_crawled?: string | null
          last_successful_crawl?: string | null
          latitude?: number | null
          level: string
          longitude?: number | null
          name: string
          parent_id?: string | null
          phone?: string | null
          platform_type?: string | null
          postcode?: string | null
          region_id: number
          report_submission_form_url?: string | null
          river_name?: string | null
          root_url?: string | null
          search_text?: string
          season_end_month?: number | null
          season_start_month?: number | null
          section_profile_id?: string | null
          session_count?: number
          source?: string | null
          source_id?: string | null
          stillwater_profile_id?: string | null
          stillwater_size_class?: string | null
          updated_at?: string
          venue_id: string
          water_type_id: number
          website?: string | null
        }
        Update: {
          acreage?: number | null
          address?: string | null
          aliases?: Json | null
          archetype?: string | null
          contact_email?: string | null
          contact_email_source?: string | null
          country?: string
          county?: string | null
          created_at?: string
          display_context?: string | null
          email?: string | null
          enriched_at?: string | null
          enrichment_confidence?: string | null
          enrichment_source?: string | null
          facebook_url?: string | null
          full_name?: string
          group_id?: string | null
          has_diary?: boolean
          has_passport?: boolean
          has_reports?: boolean
          is_active?: boolean
          is_club?: boolean | null
          is_day_ticket?: boolean | null
          is_private?: boolean | null
          is_searchable?: boolean
          is_season?: boolean | null
          is_syndicate?: boolean | null
          last_crawled?: string | null
          last_successful_crawl?: string | null
          latitude?: number | null
          level?: string
          longitude?: number | null
          name?: string
          parent_id?: string | null
          phone?: string | null
          platform_type?: string | null
          postcode?: string | null
          region_id?: number
          report_submission_form_url?: string | null
          river_name?: string | null
          root_url?: string | null
          search_text?: string
          season_end_month?: number | null
          season_start_month?: number | null
          section_profile_id?: string | null
          session_count?: number
          source?: string | null
          source_id?: string | null
          stillwater_profile_id?: string | null
          stillwater_size_class?: string | null
          updated_at?: string
          venue_id?: string
          water_type_id?: number
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "venues_new_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "fishery_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venues_new_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["region_id"]
          },
          {
            foreignKeyName: "venues_new_water_type_id_fkey"
            columns: ["water_type_id"]
            isOneToOne: false
            referencedRelation: "water_types"
            referencedColumns: ["water_type_id"]
          },
        ]
      }
      verification_codes: {
        Row: {
          code: string | null
          code_hash: string | null
          created_at: string | null
          expires_at: string
          id: string
          mobile_number: string
          user_id: string
          verified: boolean | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          code_hash?: string | null
          created_at?: string | null
          expires_at: string
          id?: string
          mobile_number: string
          user_id: string
          verified?: boolean | null
        }
        Update: {
          code?: string | null
          code_hash?: string | null
          created_at?: string | null
          expires_at?: string
          id?: string
          mobile_number?: string
          user_id?: string
          verified?: boolean | null
        }
        Relationships: []
      }
      verification_scores: {
        Row: {
          computed_at: string
          fish_id: string
          pts_exif_clean: number
          pts_location_match: number
          pts_measure_in_frame: number
          pts_measurement_entered: number
          pts_peer_witness: number
          pts_photo_submitted: number
          pts_plausibility_pass: number
          pts_time_match: number
          score_id: string
          total_score: number
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          fish_id: string
          pts_exif_clean?: number
          pts_location_match?: number
          pts_measure_in_frame?: number
          pts_measurement_entered?: number
          pts_peer_witness?: number
          pts_photo_submitted?: number
          pts_plausibility_pass?: number
          pts_time_match?: number
          score_id?: string
          total_score?: number
        }
        Update: {
          computed_at?: string
          fish_id?: string
          pts_exif_clean?: number
          pts_location_match?: number
          pts_measure_in_frame?: number
          pts_measurement_entered?: number
          pts_peer_witness?: number
          pts_photo_submitted?: number
          pts_plausibility_pass?: number
          pts_time_match?: number
          score_id?: string
          total_score?: number
        }
        Relationships: [
          {
            foreignKeyName: "verification_scores_fish_id_fkey"
            columns: ["fish_id"]
            isOneToOne: true
            referencedRelation: "notable_fish"
            referencedColumns: ["fish_id"]
          },
        ]
      }
      water_level_daily: {
        Row: {
          date: string
          flow_max_m3s: number | null
          flow_mean_m3s: number | null
          flow_min_m3s: number | null
          level_max_m: number | null
          level_mean_m: number | null
          level_min_m: number | null
          reading_count: number | null
          source: string
          station_id: string
          station_name: string | null
        }
        ComputedFields: never
        Insert: {
          date: string
          flow_max_m3s?: number | null
          flow_mean_m3s?: number | null
          flow_min_m3s?: number | null
          level_max_m?: number | null
          level_mean_m?: number | null
          level_min_m?: number | null
          reading_count?: number | null
          source: string
          station_id: string
          station_name?: string | null
        }
        Update: {
          date?: string
          flow_max_m3s?: number | null
          flow_mean_m3s?: number | null
          flow_min_m3s?: number | null
          level_max_m?: number | null
          level_mean_m?: number | null
          level_min_m?: number | null
          reading_count?: number | null
          source?: string
          station_id?: string
          station_name?: string | null
        }
        Relationships: []
      }
      water_quality_daily: {
        Row: {
          date: string
          do_max_pct: number | null
          do_mean_pct: number | null
          do_min_pct: number | null
          ph_max: number | null
          ph_mean: number | null
          ph_min: number | null
          reading_count: number | null
          station_id: string
          station_name: string | null
          temp_max_c: number | null
          temp_mean_c: number | null
          temp_min_c: number | null
          turbidity_max_ntu: number | null
          turbidity_mean_ntu: number | null
          turbidity_min_ntu: number | null
        }
        ComputedFields: never
        Insert: {
          date: string
          do_max_pct?: number | null
          do_mean_pct?: number | null
          do_min_pct?: number | null
          ph_max?: number | null
          ph_mean?: number | null
          ph_min?: number | null
          reading_count?: number | null
          station_id: string
          station_name?: string | null
          temp_max_c?: number | null
          temp_mean_c?: number | null
          temp_min_c?: number | null
          turbidity_max_ntu?: number | null
          turbidity_mean_ntu?: number | null
          turbidity_min_ntu?: number | null
        }
        Update: {
          date?: string
          do_max_pct?: number | null
          do_mean_pct?: number | null
          do_min_pct?: number | null
          ph_max?: number | null
          ph_mean?: number | null
          ph_min?: number | null
          reading_count?: number | null
          station_id?: string
          station_name?: string | null
          temp_max_c?: number | null
          temp_mean_c?: number | null
          temp_min_c?: number | null
          turbidity_max_ntu?: number | null
          turbidity_mean_ntu?: number | null
          turbidity_min_ntu?: number | null
        }
        Relationships: []
      }
      water_types: {
        Row: {
          description: string | null
          water_type: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          water_type: string
          water_type_id: number
        }
        Update: {
          description?: string | null
          water_type?: string
          water_type_id?: number
        }
        Relationships: []
      }
      weather_daily: {
        Row: {
          date: string
          granularity: string | null
          id: number
          location: string
          precip_mm: number | null
          t_avg_day: number | null
          t_max_day: number | null
          t_min_day: number | null
          wind_dir_compass: string | null
          wind_dir_deg: number | null
          wind_speed_mps: number | null
        }
        ComputedFields: never
        Insert: {
          date: string
          granularity?: string | null
          id?: never
          location: string
          precip_mm?: number | null
          t_avg_day?: number | null
          t_max_day?: number | null
          t_min_day?: number | null
          wind_dir_compass?: string | null
          wind_dir_deg?: number | null
          wind_speed_mps?: number | null
        }
        Update: {
          date?: string
          granularity?: string | null
          id?: never
          location?: string
          precip_mm?: number | null
          t_avg_day?: number | null
          t_max_day?: number | null
          t_min_day?: number | null
          wind_dir_compass?: string | null
          wind_dir_deg?: number | null
          wind_speed_mps?: number | null
        }
        Relationships: []
      }
      weather_youtube: {
        Row: {
          cloud_cover_mean_pct: number | null
          date: string | null
          fetched_at: string | null
          id: number
          latitude: number | null
          longitude: number | null
          precip_mm: number | null
          source: string | null
          t_max_c: number | null
          t_mean_c: number | null
          t_min_c: number | null
          venue_mentioned: string | null
          wind_dir_dominant_deg: number | null
          wind_speed_max_ms: number | null
        }
        ComputedFields: never
        Insert: {
          cloud_cover_mean_pct?: number | null
          date?: string | null
          fetched_at?: string | null
          id?: number
          latitude?: number | null
          longitude?: number | null
          precip_mm?: number | null
          source?: string | null
          t_max_c?: number | null
          t_mean_c?: number | null
          t_min_c?: number | null
          venue_mentioned?: string | null
          wind_dir_dominant_deg?: number | null
          wind_speed_max_ms?: number | null
        }
        Update: {
          cloud_cover_mean_pct?: number | null
          date?: string | null
          fetched_at?: string | null
          id?: number
          latitude?: number | null
          longitude?: number | null
          precip_mm?: number | null
          source?: string | null
          t_max_c?: number | null
          t_mean_c?: number | null
          t_min_c?: number | null
          venue_mentioned?: string | null
          wind_dir_dominant_deg?: number | null
          wind_speed_max_ms?: number | null
        }
        Relationships: []
      }
      wt_advice_confidence: {
        Row: {
          confidence_score: number | null
          cross_validation_score: number | null
          db_data_score: number | null
          fly_diversity_score: number | null
          method_coverage_score: number | null
          months_with_data: number | null
          n_reports: number | null
          n_venues: number | null
          n_web_sources: number | null
          water_type_id: number
          web_coverage_score: number | null
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          cross_validation_score?: number | null
          db_data_score?: number | null
          fly_diversity_score?: number | null
          method_coverage_score?: number | null
          months_with_data?: number | null
          n_reports?: number | null
          n_venues?: number | null
          n_web_sources?: number | null
          water_type_id: number
          web_coverage_score?: number | null
        }
        Update: {
          confidence_score?: number | null
          cross_validation_score?: number | null
          db_data_score?: number | null
          fly_diversity_score?: number | null
          method_coverage_score?: number | null
          months_with_data?: number | null
          n_reports?: number | null
          n_venues?: number | null
          n_web_sources?: number | null
          water_type_id?: number
          web_coverage_score?: number | null
        }
        Relationships: []
      }
      wt_advice_profiles: {
        Row: {
          confidence_score: number | null
          generated_at: string
          last_db_refresh: string | null
          n_reports: number | null
          n_sessions: number | null
          n_venues: number | null
          water_type_id: number
          water_type_name: string
          web_sources: number | null
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          generated_at: string
          last_db_refresh?: string | null
          n_reports?: number | null
          n_sessions?: number | null
          n_venues?: number | null
          water_type_id: number
          water_type_name: string
          web_sources?: number | null
        }
        Update: {
          confidence_score?: number | null
          generated_at?: string
          last_db_refresh?: string | null
          n_reports?: number | null
          n_sessions?: number | null
          n_venues?: number | null
          water_type_id?: number
          water_type_name?: string
          web_sources?: number | null
        }
        Relationships: []
      }
      wt_condition_advice: {
        Row: {
          catch_modifier: number | null
          condition_type: string
          condition_value: string
          fly_adjustments: string | null
          method_adjustments: string | null
          n_observations: number | null
          notes: string | null
          source: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          catch_modifier?: number | null
          condition_type: string
          condition_value: string
          fly_adjustments?: string | null
          method_adjustments?: string | null
          n_observations?: number | null
          notes?: string | null
          source: string
          water_type_id: number
        }
        Update: {
          catch_modifier?: number | null
          condition_type?: string
          condition_value?: string
          fly_adjustments?: string | null
          method_adjustments?: string | null
          n_observations?: number | null
          notes?: string | null
          source?: string
          water_type_id?: number
        }
        Relationships: []
      }
      wt_monthly_fly_advice: {
        Row: {
          confidence: number | null
          fly_name: string
          fly_style: string | null
          importance: string | null
          mention_count: number | null
          month: number
          notes: string | null
          rank: number | null
          source: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          fly_name: string
          fly_style?: string | null
          importance?: string | null
          mention_count?: number | null
          month: number
          notes?: string | null
          rank?: number | null
          source: string
          water_type_id: number
        }
        Update: {
          confidence?: number | null
          fly_name?: string
          fly_style?: string | null
          importance?: string | null
          mention_count?: number | null
          month?: number
          notes?: string | null
          rank?: number | null
          source?: string
          water_type_id?: number
        }
        Relationships: []
      }
      wt_monthly_method_advice: {
        Row: {
          confidence: number | null
          importance: string | null
          mention_count: number | null
          method_name: string
          month: number
          notes: string | null
          rank: number | null
          source: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          importance?: string | null
          mention_count?: number | null
          method_name: string
          month: number
          notes?: string | null
          rank?: number | null
          source: string
          water_type_id: number
        }
        Update: {
          confidence?: number | null
          importance?: string | null
          mention_count?: number | null
          method_name?: string
          month?: number
          notes?: string | null
          rank?: number | null
          source?: string
          water_type_id?: number
        }
        Relationships: []
      }
      wt_narrative_advice: {
        Row: {
          generated_at: string
          month: number
          narrative_text: string
          source: string
          water_type_id: number
          word_count: number | null
        }
        ComputedFields: never
        Insert: {
          generated_at: string
          month: number
          narrative_text: string
          source: string
          water_type_id: number
          word_count?: number | null
        }
        Update: {
          generated_at?: string
          month?: number
          narrative_text?: string
          source?: string
          water_type_id?: number
          word_count?: number | null
        }
        Relationships: []
      }
      wt_seasonal_overview: {
        Row: {
          avg_rod_average: number | null
          key_flies: string | null
          key_hatches: string | null
          key_methods: string | null
          overview_text: string | null
          peak_months: string | null
          season: string
          source: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          avg_rod_average?: number | null
          key_flies?: string | null
          key_hatches?: string | null
          key_methods?: string | null
          overview_text?: string | null
          peak_months?: string | null
          season: string
          source: string
          water_type_id: number
        }
        Update: {
          avg_rod_average?: number | null
          key_flies?: string | null
          key_hatches?: string | null
          key_methods?: string | null
          overview_text?: string | null
          peak_months?: string | null
          season?: string
          source?: string
          water_type_id?: number
        }
        Relationships: []
      }
      wt_where_to_fish: {
        Row: {
          advice_text: string
          source: string
          topic: string
          water_type_id: number
        }
        ComputedFields: never
        Insert: {
          advice_text: string
          source: string
          topic: string
          water_type_id: number
        }
        Update: {
          advice_text?: string
          source?: string
          topic?: string
          water_type_id?: number
        }
        Relationships: []
      }
      youtube_atoms: {
        Row: {
          atom_archetype: string | null
          conditions: string | null
          confidence: string | null
          content: string | null
          date_mentioned: string | null
          date_resolved: string | null
          date_source: string | null
          domain: string | null
          effective_archetype: string | null
          flies_mentioned: string | null
          flies_mentioned_raw: string | null
          id: number
          methods_mentioned: string | null
          methods_mentioned_raw: string | null
          month: number | null
          species: string | null
          tier: string | null
          tier_original: string | null
          title: string | null
          venue_id: string | null
          venue_mentioned: string | null
          venue_mentioned_raw: string | null
          video_id: string | null
          water_type: string | null
          weather_mentioned: string | null
        }
        ComputedFields: never
        Insert: {
          atom_archetype?: string | null
          conditions?: string | null
          confidence?: string | null
          content?: string | null
          date_mentioned?: string | null
          date_resolved?: string | null
          date_source?: string | null
          domain?: string | null
          effective_archetype?: string | null
          flies_mentioned?: string | null
          flies_mentioned_raw?: string | null
          id: number
          methods_mentioned?: string | null
          methods_mentioned_raw?: string | null
          month?: number | null
          species?: string | null
          tier?: string | null
          tier_original?: string | null
          title?: string | null
          venue_id?: string | null
          venue_mentioned?: string | null
          venue_mentioned_raw?: string | null
          video_id?: string | null
          water_type?: string | null
          weather_mentioned?: string | null
        }
        Update: {
          atom_archetype?: string | null
          conditions?: string | null
          confidence?: string | null
          content?: string | null
          date_mentioned?: string | null
          date_resolved?: string | null
          date_source?: string | null
          domain?: string | null
          effective_archetype?: string | null
          flies_mentioned?: string | null
          flies_mentioned_raw?: string | null
          id?: number
          methods_mentioned?: string | null
          methods_mentioned_raw?: string | null
          month?: number | null
          species?: string | null
          tier?: string | null
          tier_original?: string | null
          title?: string | null
          venue_id?: string | null
          venue_mentioned?: string | null
          venue_mentioned_raw?: string | null
          video_id?: string | null
          water_type?: string | null
          weather_mentioned?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      diary_as_reports: {
        Row: {
          best_spots: string[] | null
          content: string | null
          date: string | null
          flies: string[] | null
          humidity_mean_week: number | null
          methods: string[] | null
          precip_total_mm_week: number | null
          pressure_mean_week: number | null
          rod_average: number | null
          summary: string | null
          t_mean_week: number | null
          user_id: string | null
          venue: string | null
          week_num: number | null
          wind_speed_mean_week: number | null
          year: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      model_inputs_ready: {
        Row: {
          best_spots: string[] | null
          date: string | null
          flies: string[] | null
          humidity_mean_week: number | null
          methods: string[] | null
          precip_total_mm_week: number | null
          pressure_mean_week: number | null
          rod_average: number | null
          t_mean_week: number | null
          venue: string | null
          water_temp_week: number | null
          wind_speed_mean_week: number | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          best_spots?: string[] | null
          date?: string | null
          flies?: string[] | null
          humidity_mean_week?: number | null
          methods?: string[] | null
          precip_total_mm_week?: number | null
          pressure_mean_week?: number | null
          rod_average?: number | null
          t_mean_week?: number | null
          venue?: string | null
          water_temp_week?: number | null
          wind_speed_mean_week?: number | null
          year?: number | null
        }
        Update: {
          best_spots?: string[] | null
          date?: string | null
          flies?: string[] | null
          humidity_mean_week?: number | null
          methods?: string[] | null
          precip_total_mm_week?: number | null
          pressure_mean_week?: number | null
          rod_average?: number | null
          t_mean_week?: number | null
          venue?: string | null
          water_temp_week?: number | null
          wind_speed_mean_week?: number | null
          year?: number | null
        }
        Relationships: []
      }
      public_profiles: {
        Row: {
          avatar_url: string | null
          display_name: string | null
          profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          display_name?: string | null
          profile_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          display_name?: string | null
          profile_id?: string | null
        }
        Relationships: []
      }
      report_weather_summary: {
        Row: {
          best_spots: string[] | null
          date: string | null
          flies: string[] | null
          humidity_mean_week: number | null
          methods: string[] | null
          precip_mm: number | null
          precip_total_mm_week: number | null
          pressure_mean_week: number | null
          rod_average: number | null
          summary: string | null
          t_avg_day: number | null
          t_mean_week: number | null
          venue: string | null
          water_temp_week: number | null
          wind_dir_deg: number | null
          wind_dir_deg_week: number | null
          wind_speed_mean_week: number | null
          wind_speed_ms: number | null
          year: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _diary_upload_prepare: { Args: { p_rows: Json }; Returns: Json }
      _js_round: { Args: { x: number }; Returns: number }
      _venue_repoint: { Args: { p_from: string; p_to: string }; Returns: Json }
      apply_rod_tree: {
        Args: { p_dry_run?: boolean; p_tree: Json; p_user: string }
        Returns: Json
      }
      auto_end_stale_diary_sessions: {
        Args: { p_max_age_hours?: number }
        Returns: {
          ended_duration_minutes: number
          ended_id: string
          ended_user_id: string
          ended_venue_name: string
        }[]
      }
      clear_table: { Args: { target_table: string }; Returns: undefined }
      consume_ai_quota: {
        Args: { p_function: string; p_limit: number; p_user: string }
        Returns: boolean
      }
      current_user_managed_venue_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      current_user_writable_venue_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      diary_upload_events: { Args: { p_rows: Json }; Returns: Json }
      diary_upload_sessions: {
        Args: { p_rows: Json; p_user?: string }
        Returns: Json
      }
      get_my_group_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      get_my_profile_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_recent_venue_reports: {
        Args: { p_venue: string }
        Returns: {
          raw_text_segment: string
          report_date: string
        }[]
      }
      get_share_link: {
        Args: { p_token: string }
        Returns: {
          card_snapshot: NonNullable<Json>
          created_at: string
          expires_at: string | null
          group_id: string | null
          link_id: string
          profile_id: string | null
          session_id: string | null
          token: string
          type: string
          view_count: number
        }[]
        SetofOptions: {
          from: "*"
          to: "share_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      increment_notable_fish_witnesses: {
        Args: { p_fish_id: string }
        Returns: {
          confidence_score: number
          n_witnesses: number
          verification_tier: number
        }[]
      }
      increment_share_view: { Args: { p_token: string }; Returns: undefined }
      is_group_admin: { Args: { target_group_id: string }; Returns: boolean }
      merge_venue: {
        Args: { p_dry_run?: boolean; p_from: string; p_to: string }
        Returns: Json
      }
      purge_expired_verification_codes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recompute_angler_venue_stats: {
        Args: { p_user: string; p_venue: string }
        Returns: Json
      }
      recompute_venue_stats: { Args: { p_venue: string }; Returns: Json }
      record_reference_value: {
        Args: { p_category: string; p_value: string; p_venue?: string }
        Returns: undefined
      }
      retire_venue: {
        Args: { p_dry_run?: boolean; p_venue: string }
        Returns: Json
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      suggest_venues: {
        Args: { lim?: number; q: string }
        Returns: {
          name: string
          venue_id: string
        }[]
      }
      sync_begin: { Args: { p_table: string }; Returns: string }
      sync_finish: {
        Args: {
          p_allow_mass_delete?: boolean
          p_expected: number
          p_run: string
        }
        Returns: Json
      }
      sync_register: {
        Args: {
          p_allow_delete: boolean
          p_key: string[]
          p_mode: string
          p_scope: Json
          p_table: string
        }
        Returns: undefined
      }
      sync_stage: {
        Args: { p_op: string; p_rows: Json; p_run: string }
        Returns: number
      }
      venue_reference_columns: {
        Args: Record<PropertyKey, never>
        Returns: {
          col: string
          has_fk: boolean
          tbl: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
