import webpush from "npm:web-push@3.6.7";
import { createPilotHandler } from "./handler.ts";
import { pilotKey } from "./key.ts";

const serverSecret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

Deno.serve(createPilotHandler({
  adminSigningSecret: serverSecret,
  pushConfig: pilotKey(serverSecret),
  send: (subscription, vapidDetails) => webpush.sendNotification(subscription,
    JSON.stringify({ kind: "onix-push-pilot" }),
    { vapidDetails, TTL: 120, urgency: "high", timeout: 8000 }),
}));
