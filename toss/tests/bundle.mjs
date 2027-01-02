import { AppsInTossBundle } from "@apps-in-toss/ait-format";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import {validateProfile,qrProfile,qrTarget} from "./profile.mjs";
const release=validateProfile(process.env);
const qr=qrProfile(process.env);
assert.deepEqual(process.argv.slice(2),qr?["--qr-"+qr]:[]);
let js="";
const bytes = fs.readFileSync("doodlet.ait");
const reader = AppsInTossBundle.reader(bytes);
assert.equal(reader.appName, "doodlet");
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
  if (f.endsWith(".js")) js+=data.toString();
  assert.ok(!/sk-proj-|sb_secret_|BEGIN (?:RSA |EC )?PRIVATE KEY|api\.openai\.com/.test(data.toString()),"Unexpected credential or provider endpoint");
}
assert.doesNotMatch(js,/mock-kkeujeok|mock-auth-/);
if(release){
  for(const needle of [".createOneTimePurchaseOrder",process.env.VITE_DOODLET_ENDPOINT,
     "https://doodlet.apps.tossmini.com","transfer-v3","https://doodlet-policy.whang.chatgpt.site/transfer/"])
    assert.ok(js.includes(needle), "Missing release feature: "+needle);
  if(process.env.VITE_DOODLET_SHARED!=="live")assert.doesNotMatch(js,/eifblvimushksrvfhhdi/);
  assert.doesNotMatch(js,/doodlet\.private-apps|무료 테스트 버전/);
  for(const url of js.match(/https:\/\/[a-z0-9]+\.supabase\.co/g)??[])
    assert.equal(url,new URL(process.env.VITE_DOODLET_ENDPOINT).origin);
}else if(qr){
  const target=qrTarget;
  for(const value of [target,"https://doodlet.private-apps.tossmini.com","DEFAULT"]) assert.ok(js.includes(value),value);
  for(const url of js.match(/https:\/\/[a-z0-9]+\.supabase\.co/g)??[]) assert.equal(url,new URL(target).origin);
  assert.doesNotMatch(js,/doodlet\.apps\.tossmini\.com|transfer-v3/);
  for(const needle of ["createOneTimePurchaseOrder","/catalog"])
    assert.equal(js.includes(needle),qr==="iap",needle);
  for(const needle of ["transfer-v2","/jobs/","미수신 그림 확인"])
    assert.equal(js.includes(needle),qr==="image",needle);
}else assert.ok(!/createOneTimePurchaseOrder|\.supabase\.co\/functions\/v1\//.test(js),"Unexpected payment code or server in demo");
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
