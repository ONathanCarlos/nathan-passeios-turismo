import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  checkoutPushTopic, isIsolatedAndroidBackend, matchesCheckoutPushEndpoint, verifyCheckoutPushSweep,
} from "../../supabase/functions/_shared/checkoutAndroidGuard.ts";

test("requires exact isolated Supabase origin and rejects the current production project", () => {
  const origin = "https://abcdefghijklmnopqrst.supabase.co";
  const live = "https://tznharvftwgjpkqmxleb.supabase.co";
  assert.equal(isIsolatedAndroidBackend(origin, origin), true);
  assert.equal(isIsolatedAndroidBackend(origin + "/", origin), true);
  for(const malformed of [origin + ".example.test", origin + "?x=1", origin + "/rest/v1", live, "http://abcdefghijklmnopqrst.supabase.co"]){
    assert.equal(isIsolatedAndroidBackend(malformed, malformed), false);
  }
  assert.equal(isIsolatedAndroidBackend(origin, "https://bcdefghijklmnopqrstu.supabase.co"), false);
});

test("does not accept previous live subscriptions or invalid auth", async () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/FIXTURE_ONLY";
  const expected = createHash("sha256").update(endpoint).digest("hex");
  assert.equal(await matchesCheckoutPushEndpoint(endpoint, expected), true);
  assert.equal(await matchesCheckoutPushEndpoint(endpoint + "X", expected), false);
  assert.equal(await matchesCheckoutPushEndpoint(endpoint, ""), false);
  const secret = "an example only long service secret";
  assert.equal(await verifyCheckoutPushSweep("Bearer " + secret, secret), true);
  assert.equal(await verifyCheckoutPushSweep("Bearer " + "x".repeat(secret.length), secret), false);
  assert.equal(await verifyCheckoutPushSweep(secret, secret), false);
});

test("retries share a fixed topic and separate order event types do not collapse", async () => {
  const event = "onix:c0ddd8ba-65cd-4212-9bd7-dc28cbc82959:admin_paid";
  const topic = await checkoutPushTopic(event);
  assert.match(topic, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(await checkoutPushTopic(event), topic);
  assert.notEqual(await checkoutPushTopic(event.replace("admin_paid", "admin_payment_review")), topic);
});
