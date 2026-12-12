---
name: contrib-showcase-site
description: Prepare and submit an authentic Light Studio showcase portfolio site built and verified with psb check --level publish, original/CC0 photos, zero EXIF GPS coordinates, and zero external network requests.
---

# Submitting Official Showcase Sites (`contrib-showcase-site`)

## 1. Authenticity Requirement (Real Light Studio Output Only)

Every showcase entry MUST be created and built through Light Studio's real pipeline—**never** hand-edit exported HTML/CSS/JS to bypass checks or fake layout behavior.

1. Initialize and compose your site in a clean external directory using `pnpm psb init` / Web Studio (`pnpm studio --project <dir>`).
2. Run full publish-level verification before exporting:
   ```bash
   pnpm psb check --root <site-dir> --level publish
   pnpm psb build --root <site-dir>
   ```
   All blocking diagnostics must be `0` (clean exit `0`).

## 2. Copyright, Portrait & Privacy Clearance

1. **Image Licensing**: All photographs included in a showcase submission must be **100% original works owned by the contributor** (licensed for showcase inclusion) or explicitly **CC0 / public domain** with verifiable source attribution.
2. **Portrait & Subject Rights**: Do not submit recognizable portraits of private individuals without explicit release/consent, or sensitive/private locations.
3. **Zero EXIF GPS Leakage**: Verify that `content/assets.json` (and every exported image) enforces `location: null` and stripped GPS metadata—no latitude/longitude coordinates may appear anywhere in project files or `dist/`.

## 3. Offline & Strict CSP Verification

Confirm on the exported `dist/<locale>/` output:

1. **Zero external network requests**: No `http://` or `https://` asset, font, script, or tracker requests when opened offline in a browser.
2. **Strict CSP compliance**: Zero `'unsafe-inline'` scripts or inline event handlers; `script-src 'self'` holds across all locales.
3. **Dual-viewport check**: Capture desktop (`1440×900`) and mobile (`390×844`) screenshots from the real exported `dist/` output confirming zero horizontal overflow (`scrollWidth <= innerWidth`), zero broken images, and working navigation/language switches.

## 4. PR Checklist

Include in your Pull Request:
- Which official style family / site template (and any variant choices) the showcase demonstrates;
- Output of `pnpm psb check --root <site-dir> --level publish`;
- Copyright/CC0 confirmation for all included photographs;
- Desktop (`1440×900`) and mobile (`390×844`) screenshots.
