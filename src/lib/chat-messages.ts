import { supabase } from "@/integrations/supabase/client";

export interface ChatMessage {
  id: string;
  user_id: string;
  user_name: string;
  content: string;
  created_at: string;
}

// Derniers messages connus : réaffichés aussitôt quand on revient sur le Chat (pas de « ... »).
let last: ChatMessage[] | null = null;
let inflight: Promise<ChatMessage[] | null> | null = null;

export const lastChatMessages = () => last;
export const rememberChatMessages = (messages: ChatMessage[]) => { last = messages; };

/** Les 200 messages les PLUS RÉCENTS, du plus ancien au plus récent. null si le chargement échoue. */
export function fetchChatMessages(): Promise<ChatMessage[] | null> {
  inflight ??= (async () => {
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) return null;
      return ((data ?? []) as ChatMessage[]).reverse();
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
