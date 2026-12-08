# webanalyze (Radar tech scan)

Local Wappalyzer-style CLI used when `RADAR_WEBANALYZE_BIN` is set. Without it, Radar falls back to HTML fingerprints (Litium, Norce, Optimizely, Shopify, Centra, WordPress, WooCommerce).

## Local setup (Windows)

1. Download [webanalyze_Windows_x86_64.zip](https://github.com/rverton/webanalyze/releases/latest) into this folder and extract `webanalyze.exe`.
2. Refresh definitions:

```powershell
cd tools\webanalyze
.\webanalyze.exe -update
```

3. In `.env.local`:

```
RADAR_WEBANALYZE_BIN=C:/Projects/roveplanner/tools/webanalyze/webanalyze.exe
RADAR_WEBANALYZE_APPS=C:/Projects/roveplanner/tools/webanalyze/technologies.json
```

4. Restart `npm run dev`.

Cloud Run images install the Linux binary and `technologies.json` in the Dockerfile.

## Related Radar enrichment env (Fas 1–2)

Optional — jobs degrade gracefully when unset:

```
# Fas 1: Gemini on HTML (uses existing Vertex ADC). Set to 0 to disable.
RADAR_GEMINI_ENRICHMENT=1

# Fas 2: Serper Google search for domain candidates (only after heuristic miss)
RADAR_SERPER_API_KEY=

# Fas 2: Browserless HTML render when fetch is blocked (429/checkpoint)
RADAR_BROWSERLESS_TOKEN=
# RADAR_BROWSERLESS_URL=https://chrome.browserless.io
```

SQL: `scripts/20261208_radar_enrichment_fas12.sql` (contacts + domain source `search`).
