# Server catalog

Status: **proposed.** Nothing here is built yet. This is the list of servers mcpnext intends to ship, why each one earns a place, and the order to build them in.

The social media family has its own document: [SOCIAL.md](SOCIAL.md).

## Selection rules

A server belongs in mcpnext when it meets all of these:

1. **An agent would really call it.** It answers a question a language model cannot answer reliably from memory, or does a computation models get wrong.
2. **It is not already well served.** Where a maintained, vendor-backed server exists, mcpnext does not add another.
3. **It has a legitimate data source.** An official or openly licensed API, or pure computation. No scraping of sites that forbid it.
4. **It can be tested without credentials** in CI, using recorded fixtures.

## How to read the tables

- **Class:** `edge` runs everywhere including Cloudflare Workers. `local` needs a filesystem, native binary, or hardware and ships as npm and Docker only.
- **Key:** whether the upstream needs an API key. "No" means the server works immediately after install.
- **Prior art:** a rough signal measured on 2026-11-30, combining the number of entries in the official MCP Registry whose name matches the topic and a partial GitHub search. _None found_ and _few, weak_ mean no well-maintained server turned up; _some_ means a handful exist; _crowded_ means many; _not yet checked_ means exactly that. The registry search matches substrings in names, so these are indications and not proof. Each server's first build step repeats the check properly.

## Wave 1: the launch set

Nine servers chosen to prove the architecture across pure computation, keyless public APIs, and file analysis, and to give the project a distinctive identity on day one. All are `edge` class and need no API key.

| Server       | What it does                                                                                                                                                                                                                  | Backed by                                                                  | Prior art                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------- |
| `mail-auth`  | Audits a domain's email authentication: SPF (with lookup counting), DKIM selectors, DMARC policy, BIMI, MTA-STS, TLS-RPT. Scores the result and says what to fix.                                                             | DNS over HTTPS                                                             | Few, weak                                           |
| `web-audit`  | Inspects a URL's security posture: response headers, Content-Security-Policy analysis, cookie flags, HSTS preload status, redirect chain, `security.txt`, `robots.txt`.                                                       | Direct fetch with SSRF guard                                               | None found in the registry                          |
| `pkg-intel`  | Answers "should I depend on this package?" across npm, PyPI, crates.io, Go, and Maven: versions, deprecation, license, known vulnerabilities, dependency graph, maintenance signals, typosquat similarity.                    | Registry APIs, OSV, deps.dev, OpenSSF Scorecard                            | Some for single sources; none combining them        |
| `cron`       | Explains and validates cron expressions, lists next run times with timezone and daylight-saving handling, converts between dialects (Unix, Quartz, AWS EventBridge, GitHub Actions, Kubernetes), finds overlapping schedules. | Pure computation                                                           | Existing servers are schedulers, not calculators    |
| `unicode`    | Identifies code points, normalizes text, segments graphemes, detects confusable and mixed-script strings (IDN homographs), finds invisible and bidirectional control characters, looks up emoji.                              | Unicode data tables                                                        | Few                                                 |
| `har-lens`   | Analyzes an HTTP Archive (HAR) file: slowest requests, failures, waterfall summary, third-party weight, caching and security findings. Redacts secrets and converts entries to curl.                                          | Pure computation                                                           | None found                                          |
| `sky`        | Sun and moon rise and set, twilight, moon phase, planet positions, eclipses, visible satellite passes, space weather and aurora outlook.                                                                                      | Astronomy algorithms, CelesTrak orbital elements, NOAA space weather feeds | Some for astronomy; none found for satellite passes |
| `bharat`     | Indian public reference data and validators: bank branch by IFSC, PIN code lookup, GSTIN validation and state decoding, PAN and UPI address format checks, vehicle registration office codes, public holidays.                | Open IFSC dataset, India Post data, checksum algorithms                    | Few, weak                                           |
| `mcp-doctor` | MCP for MCP. Searches the official registry, lints a `server.json`, probes a remote MCP endpoint for protocol and auth-discovery problems, reviews tool definitions for quality issues, and validates a `SKILL.md`.           | MCP Registry API, the MCP client SDK                                       | Not yet checked                                     |

## Wave 2: breadth

| Server         | What it does                                                                                                                                                             | Backed by                                      | Class | Key    | Prior art                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ----- | ------ | ---------------------------------------------------------- |
| `domain-intel` | DNS records of every type, DNSSEC status, registration data, certificate history from transparency logs, propagation across resolvers.                                   | DNS over HTTPS, RDAP, certificate transparency | edge  | No     | Crowded for plain DNS; fewer combine RDAP and certificates |
| `web-archive`  | Finds archived copies of a URL, lists capture history, fetches a snapshot, diffs two captures.                                                                           | Internet Archive Wayback APIs                  | edge  | No     | Few, weak                                                  |
| `data-shape`   | Converts between JSON, YAML, TOML, CSV, and XML; queries with JSONPath, JMESPath, and jq syntax; validates against and infers JSON Schema; diffs and patches.            | Pure computation                               | edge  | No     | Few                                                        |
| `regex-lab`    | Tests and explains regular expressions, detects catastrophic backtracking, converts between flavors, generates matching and non-matching examples.                       | Pure computation                               | edge  | No     | Some                                                       |
| `i18n-lint`    | Validates ICU MessageFormat strings, compares translation catalogs (PO, XLIFF, ARB, JSON) for missing keys and placeholder mismatches, explains plural rules per locale. | CLDR data, pure computation                    | edge  | No     | Few                                                        |
| `color-tokens` | Contrast checks (WCAG 2 and APCA), palette generation, color space conversion, color-blindness simulation, design token format conversion.                               | Pure computation                               | edge  | No     | None found                                                 |
| `calendar`     | Parses and generates iCalendar files, expands recurrence rules, reads a public calendar URL, computes free and busy time, lists public holidays by country.              | Pure computation, Nager.Date                   | edge  | No     | Few as a calculator; hosted calendar products are crowded  |
| `solver`       | Solves constraint and optimization problems an agent states formally: boolean satisfiability, linear and integer programming, scheduling and assignment.                 | SAT and LP solvers compiled to WebAssembly     | edge  | No     | Few                                                        |
| `web-compat`   | Browser support and Baseline status for web platform features, with version data.                                                                                        | MDN browser-compat-data, web-features          | edge  | No     | Few                                                        |
| `geo-osm`      | Geocoding, reverse geocoding, nearby places by category, routing, elevation, all from open data.                                                                         | Nominatim, Overpass, OSRM                      | edge  | No     | Few                                                        |
| `aviation-wx`  | Fetches and decodes METAR, TAF, SIGMET, and pilot reports; airport details.                                                                                              | aviationweather.gov                            | edge  | No     | Few                                                        |
| `hazards`      | Recent earthquakes, active natural events, severe weather alerts, wildfire detections.                                                                                   | USGS, NASA EONET, GDACS, NOAA                  | edge  | Partly | Some for earthquakes; few combined                         |
| `open-stats`   | Finds and retrieves national statistics and economic indicators across sources through one search.                                                                       | World Bank, Eurostat, OECD, IMF, data.gov.in   | edge  | Partly | Some for single sources                                    |

## Wave 3: depth and niche

| Server          | What it does                                                                                                 | Backed by                                                    | Class | Key          | Prior art                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ----- | ------------ | ----------------------------------------------------------- |
| `sbom`          | Parses, validates, and diffs SPDX and CycloneDX documents; summarizes license obligations.                   | Pure computation                                             | edge  | No           | Few                                                         |
| `vuln-intel`    | CVE details with exploitation likelihood and known-exploited status in one answer.                           | NVD, CISA KEV, EPSS, OSV                                     | edge  | Optional     | Crowded; built only if `pkg-intel` users ask                |
| `identifiers`   | Validates and parses IBAN, BIC, VAT numbers, phone numbers, ISBN, EAN, card numbers, and postal codes.       | Checksum algorithms, libphonenumber data, VIES               | edge  | No           | Some                                                        |
| `qr-barcode`    | Generates and decodes QR codes and common barcodes; builds Wi-Fi, vCard, and UPI payloads.                   | Pure computation                                             | edge  | No           | Few, weak                                                   |
| `math-cas`      | Symbolic algebra, calculus, unit-aware arithmetic, and LaTeX to MathML conversion.                           | JavaScript computer algebra libraries                        | edge  | No           | Few                                                         |
| `iana-rfc`      | Finds and reads RFCs and looks up IANA registries: media types, ports, HTTP status codes, top-level domains. | RFC Editor, IETF Datatracker, IANA                           | edge  | No           | Some                                                        |
| `scholar`       | Scholarly search with citation graph traversal, open-access links, and retraction checks.                    | OpenAlex, Crossref, Unpaywall, arXiv, PubMed                 | edge  | No           | Some; differentiator is graph and retractions               |
| `law`           | Case law and legislation search across jurisdictions.                                                        | CourtListener, EUR-Lex, legislation.gov.uk, Federal Register | edge  | Partly       | Few                                                         |
| `chem-bio`      | Compounds, proteins, and structures.                                                                         | PubChem, ChEMBL, UniProt, RCSB PDB                           | edge  | No           | Few                                                         |
| `food`          | Product lookup by barcode, nutrition facts, ingredient and allergen analysis.                                | Open Food Facts, USDA FoodData Central                       | edge  | Partly       | Few, weak                                                   |
| `music`         | Music theory (scales, chords, transposition, progressions), MIDI file inspection, and recording metadata.    | Pure computation, MusicBrainz                                | edge  | No           | Few, weak                                                   |
| `marine`        | Tide predictions, marine forecasts, and buoy observations.                                                   | NOAA CO-OPS, NDBC, Open-Meteo                                | edge  | No           | Not yet checked                                             |
| `airspace`      | Live aircraft positions and flight tracks.                                                                   | OpenSky Network, community ADS-B feeds                       | edge  | Optional     | Few                                                         |
| `transit`       | Departures, trip planning, and service alerts from public transit feeds.                                     | GTFS and GTFS-realtime feeds, Transitland                    | edge  | Partly       | Few                                                         |
| `diagram`       | Validates and renders Mermaid, Graphviz, and D2 diagrams.                                                    | Rendering libraries                                          | local | No           | Some                                                        |
| `git-forensics` | Repository history analysis: churn hotspots, ownership, knowledge concentration, files that change together. | Local git                                                    | local | No           | Not yet checked for analysis; plain git servers are crowded |
| `log-lens`      | Parses web server and JSON logs; aggregates, finds anomalies, and summarizes.                                | Pure computation                                             | local | No           | Not yet checked                                             |
| `printer-3d`    | Monitors and controls a 3D printer, analyzes G-code, inspects STL files.                                     | OctoPrint and Moonraker APIs                                 | local | Device token | None found                                                  |

## Wave 4: hardware and local systems

These need physical devices or native libraries and come last because they are hardest to test.

| Server        | What it does                                                                                      | Class | Prior art |
| ------------- | ------------------------------------------------------------------------------------------------- | ----- | --------- |
| `fieldbus`    | Reads and writes industrial and embedded buses: serial ports, Modbus RTU and TCP, CAN.            | local | Few, weak |
| `mqtt`        | Subscribes, publishes, and inspects topics on an MQTT broker.                                     | local | Few       |
| `media-probe` | Reads image and video metadata, computes perceptual hashes, inspects container and codec details. | local | Few       |

## Deliberately not building

These areas already have strong, often vendor-maintained servers. Adding another helps nobody.

| Area                                                                                | Why not                                                                    |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Source hosting, issue trackers, chat for work, documents, databases, cloud consoles | Vendors ship official servers.                                             |
| Filesystem, shell, git commands, browser automation, web search and fetch           | Reference implementations and many mature alternatives exist.              |
| Agent memory and knowledge graphs                                                   | Heavily crowded.                                                           |
| General weather, maps from commercial providers, stock prices                       | Crowded.                                                                   |
| OpenAPI-to-tools proxies                                                            | Crowded, and generic wrappers conflict with the task-shaped tool standard. |
| Patents, chess engines, browser accessibility scanning                              | Crowded.                                                                   |
| Home automation hubs                                                                | Served by the platforms themselves.                                        |
| Indian Railways, and other services with no official API                            | Would require scraping.                                                    |

## Summary

| Wave   | Servers | Theme                                                                          |
| ------ | ------- | ------------------------------------------------------------------------------ |
| 1      | 9       | Launch set: keyless, edge, distinctive                                         |
| 2      | 13      | Breadth across developer tools and open data                                   |
| 3      | 18      | Depth and niche domains                                                        |
| 4      | 3       | Hardware and local systems                                                     |
| Social | 24      | One server per platform with a usable official API; see [SOCIAL.md](SOCIAL.md) |
