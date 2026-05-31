import { Storage } from "@google-cloud/storage";
import { statSync } from "fs";
const EP = "http://127.0.0.1:1106";
const storage = new Storage({
  credentials: {
    audience: "replit", subject_token_type: "access_token",
    token_url: `${EP}/token`, type: "external_account",
    credential_source: { url: `${EP}/credential`, format: { type: "json", subject_token_field_name: "access_token" } },
    universe_domain: "googleapis.com",
  }, projectId: "",
});
const publicPath = (process.env.PUBLIC_OBJECT_SEARCH_PATHS || "").split(",")[0].trim();
const m = publicPath.match(/^\/([^/]+)\/(.+)$/);
if (!m) throw new Error("Bad PUBLIC_OBJECT_SEARCH_PATHS: " + publicPath);
const bucketName = m[1], prefix = m[2];
const localPath = process.argv[2];
const baseName = process.argv[3] || localPath.split("/").pop();
if (!localPath) throw new Error("usage: up-file.mjs <localPath> [objectBaseName]");
const objectName = `${prefix}/${baseName}`;
const sizeMB = (statSync(localPath).size / 1e6).toFixed(1);
const bucket = storage.bucket(bucketName), file = bucket.file(objectName);
console.log(`Uploading ${localPath} (${sizeMB} MB) -> gs://${bucketName}/${objectName}`);
await bucket.upload(localPath, { destination: objectName, resumable: true, metadata: { contentType: "application/octet-stream" } });
console.log("Upload complete.");
const request = { bucket_name: bucketName, object_name: objectName, method: "GET", expires_at: new Date(Date.now() + 604800 * 1000).toISOString() };
const resp = await fetch(`${EP}/object-storage/signed-object-url`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
if (!resp.ok) throw new Error("sign failed " + resp.status);
const { signed_url } = await resp.json();
console.log("URL_START");
console.log(signed_url);
console.log("URL_END");
