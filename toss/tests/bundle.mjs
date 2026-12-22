import { AppsInTossBundle } from "@apps-in-toss/ait-format";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const bytes = fs.readFileSync("kkeujeok.ait");
const reader = AppsInTossBundle.reader(bytes);
assert.equal(reader.appName, "kkeujeok");
const meta = JSON.parse(
  Buffer.from(await reader.readEntry("bundle.json")).toString(),
);
assert.equal(meta.sdk.name, "@apps-in-toss/web-framework");
assert.equal(meta.sdk.version, "3.13.0");
assert.deepEqual(
  meta.config.permissions.map((p) => p.name + ":" + p.access).sort(),
  ["camera:access", "photos:read", "photos:write"],
);
const files = fs
  .readdirSync("dist", { recursive: true })
  .filter((f) => fs.statSync("dist/" + f).isFile());
assert.deepEqual(
  reader.listEntries().sort(),
  [
    "bundle.json",
    "project-package.json",
    ...files.map((f) => "sources/" + f),
  ].sort(),
);
for (const f of files) {
  const data = Buffer.from(await reader.readEntry("sources/" + f));
  assert(data.equals(fs.readFileSync("dist/" + f)));
  if (f.endsWith(".js"))
    assert.doesNotMatch(
      data.toString(),
      /mock-kkeujeok|mock-auth-|createOneTimePurchaseOrder|sk-proj-|sb_secret_|BEGIN PRIVATE KEY|api\.openai\.com|\.supabase\.co\/functions\/v1\//,
    );
}
for (const f of [
  "drawing-girl.jpg",
  "Gaegu-Regular.ttf",
  "Gaegu-Bold.ttf",
  "walk.png",
]) {
  assert(
    files.some((n) =>
      fs.readFileSync("dist/" + n).equals(fs.readFileSync("../assets/" + f)),
    ),
    f,
  );
}
console.log(
  "Verified",
  meta.sdk,
  files.length,
  "files, sha256",
  createHash("sha256").update(bytes).digest("hex"),
);
