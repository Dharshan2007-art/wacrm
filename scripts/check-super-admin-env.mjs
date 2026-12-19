import fs from "node:fs";

const path = ".env.local";
if (!fs.existsSync(path)) {
  console.log("CONFIGURED: no");
  console.log("REASON: file_missing");
  process.exit(0);
}

const text = fs.readFileSync(path, "utf8");
const keys = [];
for (const line of text.split(/\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq === -1) continue;
  keys.push(trimmed.slice(0, eq).trim());
}

const exact = keys.includes("WACRM_SUPER_ADMIN_USER_ID");
const similar = keys.filter((k) =>
  /super.?admin|WACRM_SUPER/i.test(k) && k !== "WACRM_SUPER_ADMIN_USER_ID",
);

console.log(`EXACT_KEY_PRESENT: ${exact ? "yes" : "no"}`);
console.log(`SIMILAR_KEYS: ${similar.length ? similar.join(",") : "none"}`);

if (!exact) {
  console.log("CONFIGURED: no");
  console.log("REASON: key_absent");
  process.exit(0);
}

const match = text.match(/^\s*WACRM_SUPER_ADMIN_USER_ID\s*=\s*(.*)$/m);
let value = (match?.[1] ?? "").trim();
if (
  (value.startsWith('"') && value.endsWith('"')) ||
  (value.startsWith("'") && value.endsWith("'"))
) {
  value = value.slice(1, -1).trim();
}

if (!value) {
  console.log("CONFIGURED: no");
  console.log("REASON: empty");
  process.exit(0);
}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

console.log("CONFIGURED: yes");
console.log(`VALID_UUID: ${uuid.test(value) ? "yes" : "no"}`);
console.log(`VALUE_LENGTH: ${value.length}`);
console.log(`HAS_WHITESPACE: ${/\s/.test(value) ? "yes" : "no"}`);
console.log(
  `PLACEHOLDER_LIKE: ${/00000000|your-|paste|example/i.test(value) ? "yes" : "no"}`,
);
