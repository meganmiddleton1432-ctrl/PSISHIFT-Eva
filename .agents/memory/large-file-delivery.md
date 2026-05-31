---
name: Large file delivery to user
description: How to hand downloadable files (backups, archives, weights) to the user reliably
---

Rule: To give the user a downloadable file, upload it to the object-storage public
dir and hand them the signed GET URL. Do NOT rely on present_asset for anything you
need to survive past the current turn.

**Why:** Untracked files (e.g. export/*.tar, *.tar.gz) are removed at every
checkpoint ("Loop ended"), so present_asset download cards break with "file not
found" once the turn ends. Only committed files survive on disk, and *.tar.gz is
gitignored anyway. Object storage (GCS) is external and unaffected by checkpoints;
signed URLs last 7 days and download in any browser (no in-chat size limit).

**How to apply:**
- Reuse the sidecar upload pattern: @google-cloud/storage external_account creds via
  http://127.0.0.1:1106, upload to the PUBLIC_OBJECT_SEARCH_PATHS bucket/prefix, then
  POST /object-storage/signed-object-url to sign. See .runtmp/up-file.mjs (generic:
  argv localPath + objectName) and .runtmp/upload-backup.mjs.
- Hard limits that shaped this: a single shell call is cut ~100-120s. ~13MB/s upload,
  so multi-GB uploads (the 1.6G full backup) do NOT finish in one call; split into
  pieces under ~350M. tar of many small files (.git has ~3300 loose objects) also
  exceeds the window, so git was split: packs (exclude .git/objects/[0-9a-f][0-9a-f])
  + two loose halves. Build+upload each piece in ONE bash call.
- For PSISHIFT-Eva the useful split: code+data (~16M, excludes node_modules/models/
  .git/.local/.pythonlibs/.cache), the two gguf weights uploaded directly (no tar),
  and 3 git parts. ~60M of real code+data; the rest is reinstallable bulk.
