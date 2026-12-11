import assert from "node:assert/strict";
import test from "node:test";
import { buildHookRequest, classifyHook, inspectWebhookUrl, isPrivateAddress, maskHookUrl, sanitizeEvent } from "./webhooks.ts";

const event = sanitizeEvent({
  event: "desk.disconnected",
  mode: "STOPPED",
  price: 100.129,
  equity: 1000,
  cash: 1000,
  realizedNet: 0,
  note: "Operator disconnected the desk.",
  time: "2026-11-30T12:00:00.000Z",
});

test("classifies common webhook hosts", () => {
  assert.equal(classifyHook("https://discord.com/api/webhooks/1/secret"), "discord");
  assert.equal(classifyHook("https://hooks.slack.com/services/T/B/x"), "slack");
  assert.equal(classifyHook("https://example.webhook.office.com/webhookb2/a"), "teams");
  assert.equal(classifyHook("https://ntfy.sh/adl-desk"), "ntfy");
  assert.equal(classifyHook("https://hooks.example.com/catch/1"), "generic");
});

test("rejects private and non-https webhook urls", () => {
  assert.equal(inspectWebhookUrl("http://hooks.example.com/a").ok, false);
  assert.equal(inspectWebhookUrl("https://127.0.0.1/hook").ok, false);
  assert.equal(inspectWebhookUrl("https://user:pass@hooks.example.com/a").ok, false);
  assert.equal(inspectWebhookUrl("https://10.1.2.3/hook").ok, false);
  const ok = inspectWebhookUrl("https://discord.com/api/webhooks/99/token");
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.kind, "discord");
});

test("masks the secret segment and shapes a discord body", () => {
  assert.equal(maskHookUrl("https://discord.com/api/webhooks/99/supersecret"), "discord.com/api/webhooks/99/••••");
  const req = buildHookRequest("discord", event);
  const body = JSON.parse(req.body) as { embeds: { title: string }[] };
  assert.equal(body.embeds[0]?.title, "Desk disconnected");
  assert.equal(req.contentType, "application/json");
});

test("generic payload keeps the event name", () => {
  const req = buildHookRequest("generic", event);
  const body = JSON.parse(req.body) as { event: string; product: string };
  assert.equal(body.event, "desk.disconnected");
  assert.equal(body.product, "BTC-USD");
  assert.equal(req.headers["X-ADL-Event"], "desk.disconnected");
});

test("private address helper", () => {
  assert.equal(isPrivateAddress("8.8.8.8"), false);
  assert.equal(isPrivateAddress("192.168.1.9"), true);
  assert.equal(isPrivateAddress("::1"), true);
});
