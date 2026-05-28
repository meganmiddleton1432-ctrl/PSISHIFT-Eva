---
name: npm overrides gotchas
description: Patterns that break or silently no-op when using package.json `overrides` to patch transitive vulnerabilities.
---

# Rules

1. **An override key whose value range already satisfies the direct dep's range causes `EOVERRIDE`**, even though it would be a no-op. e.g. direct `ws ^8.18.0` + override `ws >=8.21.0` errors out. Fix: bump the direct dep instead of overriding.
2. **`>=` overrides do NOT force highest-available** — npm picks the lowest version that satisfies BOTH the parent's range AND the override. If a parent asks `^10.0.0` and override is `>=9.0.7`, npm keeps the already-installed `10.1.2` even when `10.2.5` is published and would patch the vuln. Use `>=10.2.5` to force forward.
3. **Overrides do NOT retroactively update an existing `node_modules`/lockfile** for duplicates pinned by sibling trees. After editing overrides, `rm -rf node_modules package-lock.json` then reinstall, or stragglers remain.
4. **Cross-major overrides can leak into legacy install-time tooling** (e.g. forcing `minimatch >=10` into `glob@7` via `sqlite3`/`node-gyp@8`). Currently resolves but is fragile — prefer scoping when possible.

**Why:** Hit all four during the 111→12 vuln cleanup; each cost a failed install or a stale-audit reading.

**How to apply:** When patching transitive vulns: (a) check if the package is also a direct dep — if yes, bump direct, don't override; (b) set the override floor at or above the vuln's fixed-in version, not just "any patched"; (c) always wipe lockfile + node_modules after editing overrides and re-audit; (d) scope to specific parent trees if the override crosses majors.
