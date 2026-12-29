// @vitest-environment jsdom
import { vi, it, expect, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { type ReactNode } from "react";
const mocks = vi.hoisted(() => ({read:vi.fn(),write:vi.fn(),toast:vi.fn()}));
vi.mock("@/contexts/AuthContext",()=>({useAuth:()=>({user:{id:"test-user"}})}));
vi.mock("sonner",()=>({toast:{error:mocks.toast}}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>({select:()=>({eq:()=>({eq:()=>({eq:()=>({maybeSingle:mocks.read})})})}),upsert:mocks.write})}}));
import { useGhillieConsent } from "./useGhillieConsent";
function setup(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return renderHook(()=>useGhillieConsent(),{wrapper:({children}:{children:ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});}
beforeEach(()=>{vi.clearAllMocks();mocks.read.mockResolvedValue({data:null,error:null});mocks.write.mockResolvedValue({error:null});});
it("failed read never counts as agreement",async()=>{mocks.read.mockResolvedValue({data:null,error:{message:"failed"}});const {result}=setup();await waitFor(()=>expect(result.current.ready).toBe(true));expect(result.current.agreed).toBe(false);});
it("failed save returns false without granting consent",async()=>{mocks.write.mockResolvedValue({error:{message:"failed"}});const {result}=setup();await waitFor(()=>expect(result.current.ready).toBe(true));let saved;await act(async()=>{saved=await result.current.agree();});expect(saved).toBe(false);expect(result.current.agreed).toBe(false);expect(mocks.toast).toHaveBeenCalledWith("Couldn't save that. Try again.");});
it("successful save records the agreed version before enabling questions",async()=>{const {result}=setup();await waitFor(()=>expect(result.current.ready).toBe(true));mocks.read.mockResolvedValue({data:{id:1},error:null});await act(async()=>{expect(await result.current.agree()).toBe(true);});await waitFor(()=>expect(result.current.agreed).toBe(true));expect(mocks.write).toHaveBeenCalledWith({user_id:"test-user",kind:"ai",version:"ai-1",source:"web"},{onConflict:"user_id,kind,version",ignoreDuplicates:true});});
