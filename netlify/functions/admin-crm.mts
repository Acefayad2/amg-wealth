import type { Config, Context } from "@netlify/functions";
import { cleanText, manualOptInEvidence, publicError, requireUuid, validTimezone, verifySameOrigin } from "./_shared/crm.mjs";
import { normalizeUsPhone } from "./_shared/us-phone.mjs";
import { verifyQuoTransport } from "./_shared/quo.mjs";
import { getAuthenticatedUser } from "./_shared/supabase.mjs";
import { getPool, verifyCrmStorage } from "./_shared/db.mjs";
import { accountSidebarNames } from "../../integrations/account-name-sync.mjs";
import { queueImmediateMessage } from "../../integrations/quo-dispatch.mjs";

const headers = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });

function rpcError(error: { code?: string; message?: string }): never {
  if (error.code === "42501") throw Object.assign(new Error("AMG CRM admin access required."), { status: 403 });
  if (error.code === "40001") throw Object.assign(new Error("CRM state changed; refresh and try again."), { status: 409 });
  throw new Error(error.message || "The CRM request could not be completed.");
}

export default async function handler(req: Request, _context: Context) {
  try {
    const { client, user } = await getAuthenticatedUser(req);
    if (req.method === "GET") {
      const { data, error } = await client.rpc("amg_crm_get_state");
      if (error) rpcError(error);
      const { data: dispatchControl, error: dispatchError } = await client.rpc("amg_crm_get_dispatch_control");
      if (dispatchError) rpcError(dispatchError);
      const { data: schedulerEvents, error: schedulerError } = await client.rpc("amg_crm_get_scheduler_events");
      if (schedulerError) rpcError(schedulerError);
      const { data: adminInvitations, error: invitationError } = await client.rpc("amg_crm_get_admin_invitations");
      if (invitationError) rpcError(invitationError);
      const contacts = (data as { contacts?: { id: string; phone: string }[] })?.contacts || [];
      // Only enrich rows returned by the admin-authorized CRM state RPC.
      const createdRows: { id: string; created_at: Date }[] = contacts.length
        ? await Promise.resolve().then(() => getPool().query(
          "SELECT id, created_at FROM amg_private.crm_contacts WHERE id = ANY($1::uuid[])",
          [contacts.map(({ id }) => id)],
        )).then((result) => result.rows).catch(() => [])
        : [];
      const createdById = new Map(createdRows.map(({ id, created_at }) => [id, created_at]));
      const accountRows = await Promise.resolve().then(() => getPool().query(`
        SELECT a.id, a.full_name, a.phone FROM public.amg_app_profiles a
        JOIN auth.users u ON u.id = a.id
        WHERE COALESCE(a.is_test_account, false) = false
          AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until < now())
      `)).then((result) => result.rows).catch(() => []);
      const emergencyDisabled = Netlify.env.get("AMG_QUO_EMERGENCY_DISABLE") === "true";
      const transport = await verifyQuoTransport({
        apiKey: Netlify.env.get("QUO_API_KEY"),
        fromNumber: Netlify.env.get("QUO_FROM_NUMBER"),
        phoneNumberId: Netlify.env.get("QUO_PHONE_NUMBER_ID"),
        enabled: Boolean((dispatchControl as { individual_enabled?: boolean; scheduled_enabled?: boolean })?.individual_enabled
          || (dispatchControl as { individual_enabled?: boolean; scheduled_enabled?: boolean })?.scheduled_enabled) && !emergencyDisabled,
      });
      return json({ ...(data as Record<string, unknown>), contacts: contacts.map((contact) => ({ ...contact, created_at: createdById.get(contact.id) ?? null })),
        sidebar_names: accountSidebarNames(contacts, accountRows), dispatch_control: dispatchControl, scheduler_events: schedulerEvents,
        admin_invitations: adminInvitations,
        storage_verified: await verifyCrmStorage(),
        transport: { ...transport, emergency_disabled: emergencyDisabled } });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
    verifySameOrigin(req);
    const input = await req.json() as Record<string, unknown>;

    if (input.action === "set_dispatch_channel") {
      const channel = input.channel;
      if (channel !== "individual" && channel !== "scheduled") throw new Error("Sending channel is invalid.");
      if (typeof input.enabled !== "boolean") throw new Error("Sending state is invalid.");
      const expectedVersion = Number(input.expectedVersion);
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new Error("Sending state version is invalid.");
      if (input.enabled) {
        if (Netlify.env.get("AMG_QUO_EMERGENCY_DISABLE") === "true") {
          throw Object.assign(new Error("The emergency sending lock is active."), { status: 503 });
        }
        if (!await verifyCrmStorage()) {
          throw Object.assign(new Error("CRM scheduler storage is unavailable. Sending remains disabled."), { status: 503 });
        }
        const verified = await verifyQuoTransport({
          apiKey: Netlify.env.get("QUO_API_KEY"), fromNumber: Netlify.env.get("QUO_FROM_NUMBER"),
          phoneNumberId: Netlify.env.get("QUO_PHONE_NUMBER_ID"), enabled: false,
        });
        if (!verified.verified) throw Object.assign(new Error("The approved AMG Quo sender is not verified."), { status: 503 });
      }
      const { data, error } = await client.rpc("amg_crm_set_dispatch_channel", {
        p_channel: channel, p_enabled: input.enabled, p_expected_version: expectedVersion,
      });
      if (error) rpcError(error);
      return json({ dispatch_control: data });
    }

    if (input.action === "create_admin_invitation") {
      const phone = normalizeUsPhone(input.phone);
      if (!phone) throw new Error("Enter a valid US phone number.");
      const { data, error } = await client.functions.invoke("amg-admin-invite", { body: { phone } });
      if (error) throw Object.assign(new Error("The secure invitation service could not be reached."), { status: 503 });
      if (data?.error) throw Object.assign(new Error(String(data.error)), { status: 409 });
      return json(data, data?.already_pending ? 200 : 201);
    }

    if (input.action === "save_contact") {
      const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
      if ([...fullName].length > 160) throw new Error("Contact name must be 160 characters or fewer.");
      const phone = normalizeUsPhone(cleanText(input.phone, 40, "Phone number"));
      if (!phone) throw new Error("Enter a valid US phone number.");
      const consentStatus = String(input.consentStatus);
      if (!["pending", "opted_in", "opted_out"].includes(consentStatus)) throw new Error("Consent status is invalid.");
      const id = input.id ? requireUuid(input.id, "Contact") : null;
      let evidence = typeof input.consentEvidence === "string" ? input.consentEvidence.trim() : "";
      if (!id && consentStatus === "opted_in") {
        if (input.consentConfirmed !== true) throw new Error("Consent confirmation is required for a new opted-in contact.");
        evidence = manualOptInEvidence(evidence);
      }
      if (evidence.length > 2200) throw new Error("Consent evidence must be 2200 characters or fewer.");
      if (consentStatus === "opted_in" && !evidence) throw new Error("Consent evidence is required before a contact can receive texts.");
      if (!validTimezone(input.timezone)) throw new Error("Timezone is invalid.");
      const { data, error } = await client.rpc("amg_crm_save_contact_versioned", {
        p_id: id, p_full_name: fullName || null, p_phone: phone, p_consent_status: consentStatus,
        p_consent_evidence: evidence, p_timezone: input.timezone,
        p_expected_updated_at: typeof input.expectedUpdatedAt === "string" ? input.expectedUpdatedAt : null,
      });
      if (error) rpcError(error);
      return json({ id: data }, id ? 200 : 201);
    }

    if (input.action === "set_membership") {
      const { error } = await client.rpc("amg_crm_set_membership", {
        p_contact_id: requireUuid(input.contactId, "Contact"),
        p_group_id: requireUuid(input.groupId, "Group"), p_is_member: input.isMember === true,
      });
      if (error) rpcError(error);
      return json({ ok: true });
    }

    if (input.action === "save_message") {
      const body = cleanText(input.body, 1600, "Message");
      const targetType = input.targetType;
      if (targetType !== "individual" && targetType !== "group") throw new Error("Recipient type is invalid.");
      const status = input.status;
      if (status !== "draft" && status !== "scheduled") throw new Error("Message status is invalid.");
      if (!validTimezone(input.timezone)) throw new Error("Timezone is invalid.");
      const scheduledFor = status === "scheduled" ? new Date(String(input.scheduledFor)) : null;
      if (scheduledFor && (!Number.isFinite(scheduledFor.getTime()) || scheduledFor.getTime() <= Date.now())) {
        throw new Error("Scheduled time must be in the future.");
      }
      const { data, error } = await client.rpc("amg_crm_save_message_versioned", {
        p_message_id: input.messageId ? requireUuid(input.messageId, "Message") : null,
        p_body: body, p_target_type: targetType, p_target_id: requireUuid(input.targetId, "Recipient"),
        p_status: status, p_scheduled_for: scheduledFor?.toISOString() ?? null,
        p_timezone: input.timezone, p_idempotency_key: requireUuid(input.idempotencyKey, "Request key"),
        p_expected_updated_at: typeof input.expectedUpdatedAt === "string" ? input.expectedUpdatedAt : null,
      });
      if (error) rpcError(error);
      return json({ id: data }, input.messageId ? 200 : 201);
    }

    if (input.action === "send_message_now") {
      if (Netlify.env.get("AMG_QUO_EMERGENCY_DISABLE") === "true") {
        throw Object.assign(new Error("The emergency sending lock is active."), { status: 503 });
      }
      if (!await verifyCrmStorage()) {
        throw Object.assign(new Error("CRM delivery storage is unavailable. Nothing was sent."), { status: 503 });
      }
      const body = cleanText(input.body, 1600, "Message");
      const targetType = input.targetType;
      if (targetType !== "individual" && targetType !== "group") throw new Error("Recipient type is invalid.");
      if (!validTimezone(input.timezone)) throw new Error("Timezone is invalid.");
      const personalizeName = targetType === "individual" && input.personalizeName === true;
      const result = await queueImmediateMessage({
        messageId: input.messageId ? requireUuid(input.messageId, "Message") : null,
        body,
        targetType,
        targetId: requireUuid(input.targetId, "Recipient"),
        timezone: String(input.timezone),
        idempotencyKey: requireUuid(input.idempotencyKey, "Request key"),
        actorId: user.id,
        personalizeName,
      });
      const authorization = req.headers.get("authorization");
      const background = await fetch(new URL("/.netlify/functions/admin-crm-immediate-background", req.url), {
        method: "POST",
        headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
        body: JSON.stringify({ messageId: result.messageId, personalizeName }),
      });
      if (background.status !== 202) {
        throw Object.assign(new Error("The message was queued, but background delivery could not be started."), { status: 503 });
      }
      return json(result, 202);
    }

    if (input.action === "save_recurring_reminder") {
      const name = cleanText(input.name, 160, "Reminder name");
      const body = cleanText(input.body, 1600, "Message");
      if (input.status !== "draft") throw new Error("Recurring reminders stay inactive until delivery is approved.");
      if (input.timezone !== "America/New_York") throw new Error("AMG recurring reminders use America/New_York.");
      const localTime = typeof input.localTime === "string" ? input.localTime.trim() : "";
      if (localTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime)) throw new Error("Send time is invalid.");
      const weekdays = Array.isArray(input.weekdays) ? input.weekdays.map(Number) : [];
      if (!weekdays.length || weekdays.some((day, index) =>
        !Number.isInteger(day) || day < 0 || day > 6 || weekdays.indexOf(day) !== index
      )) throw new Error("Recurring weekdays are invalid.");
      const startDate = String(input.startDate || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error("Start date is invalid.");
      const targetGroupId = input.targetGroupId ? requireUuid(input.targetGroupId, "Recipient group") : null;
      const zoomUrl = typeof input.zoomUrl === "string" ? input.zoomUrl.trim() : "";
      if (zoomUrl) {
        const parsed = new URL(zoomUrl);
        if (parsed.protocol !== "https:") throw new Error("Zoom URL must use HTTPS.");
      }
      const { data, error } = await client.rpc("amg_crm_save_recurring_reminder_versioned", {
        p_id: input.id ? requireUuid(input.id, "Recurring reminder") : null,
        p_name: name,
        p_body: body,
        p_target_group_id: targetGroupId,
        p_zoom_url: zoomUrl || null,
        p_timezone: input.timezone,
        p_local_time: localTime || null,
        p_weekdays: weekdays,
        p_start_date: startDate,
        p_status: "draft",
        p_idempotency_key: requireUuid(input.idempotencyKey, "Request key"),
        p_expected_updated_at: typeof input.expectedUpdatedAt === "string" ? input.expectedUpdatedAt : null,
      });
      if (error) rpcError(error);
      return json({ id: data }, input.id ? 200 : 201);
    }

    if (input.action === "set_recurring_status") {
      const status = String(input.status);
      if (!["active", "paused", "draft"].includes(status)) throw new Error("Recurring reminder status is invalid.");
      const expectedUpdatedAtRaw = String(input.expectedUpdatedAt);
      const expectedUpdatedAt = new Date(expectedUpdatedAtRaw);
      if (!Number.isFinite(expectedUpdatedAt.getTime())) throw new Error("Reminder version is invalid.");
      const { data, error } = await client.rpc("amg_crm_set_recurring_status", {
        p_id: requireUuid(input.id, "Recurring reminder"), p_status: status,
        // Keep PostgreSQL microseconds intact; Date#toISOString truncates them.
        p_expected_updated_at: expectedUpdatedAtRaw,
      });
      if (error) rpcError(error);
      return json({ recurring_reminder: data });
    }

    return json({ error: "Action is invalid." }, 400);
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 400;
    return json({ error: [401, 403, 409, 503].includes(status) ? (error as Error).message : publicError(error) }, status || 400);
  }
}

export const config: Config = {
  path: "/api/admin/crm",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 120 },
};
