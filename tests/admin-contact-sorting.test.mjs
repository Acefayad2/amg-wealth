import test from "node:test";
import assert from "node:assert/strict";
import { sortContacts, filterContacts } from "../admin/core.mjs";

const contact = (id, full_name, created_at, updated_at) => ({id, full_name, created_at, updated_at, phone: "+120255501" + id});
const recent = contact(23, "Ana Young", "2026-12-10T12:00:00Z");
const old = contact(24, "Zia Alvarez Jr.", "2026-12-01T12:00:00Z", "2026-12-21T12:00:00Z");
const unknown = contact(25, null, null);
const other = contact(26, "Rivera, Sam", "invalid");
const rows = [recent, old, unknown, other];
const ids = (r) => r.map(({ id }) => id);
test("contacts default to last name A–Z with phone-only rows last without mutating input", () => {
  assert.deepEqual(ids(sortContacts(rows)), [24, 26, 23, 25]);
  assert.deepEqual(ids(rows), [23, 24, 25, 26]);
});
test("newest uses creation, not edit time, with unknown dates last", () => {
  assert.deepEqual(ids(sortContacts(rows, "newest")), [23, 24, 26, 25]);
  assert.deepEqual(ids(sortContacts(filterContacts(rows, "120255501"), "newest")), [23, 24, 26, 25]);
  assert.deepEqual(ids(sortContacts(filterContacts(rows, "alvarez"), "newest")), [24]);
});
