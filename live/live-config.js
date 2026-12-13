/* Where the live room runs.
   The publishable key is made for browsers, so it is fine in a public repo. It does not protect
   anything on its own: rooms are public channels for now, so anyone who knows a room name can
   listen and send (see live/README.md, "Who can send"). */
export const LIVE_CONFIG = {
  supabaseUrl: "https://jeafjpnkydijveozfnih.supabase.co",
  supabaseKey: "sb_publishable_cNP-LtTvjT9rWOTyGlLQ5w_5dpa_aav",
  // Pinned browser build of supabase-js, loaded only when a page joins a room.
  supabaseJs: "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm",
  // Used when the address has no ?room=. Hard to guess, but not a secret.
  defaultRoom: "palm-demo-7k3q"
};
