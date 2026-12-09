# Profile source and handoff

Local source for **addicted2crypto/addicted2crypto**, reviewed November 5, 2026. Nothing has been published. The DCGP product README is separate.

Writing preferences: use plain punctuation, no em dashes, and direct descriptions of the work. Never add co-author trailers or assistant authorship credits. The standing attribution rule is recorded as GIT-004 in HARDRULES.md.

## Use this file

The newest handoff is `COPY-THIS-NO-VIEWER-README.txt`, with `NO-VIEWER-PROFILE-PREVIEW.html` as its preview. All earlier copy-file aliases have also been refreshed.

For an unambiguous raw-text copy, open **`COPY-THIS-ANIMATED-README.txt`**. It is byte-for-byte identical to the latest animated `README.md`; copy its entire contents into GitHub's README editor. `ANIMATED-PROFILE-PREVIEW.html` is the matching visual preview. These distinct filenames avoid confusing the latest animated handoff with an earlier static revision.

**`README.md` is the default copy/paste edition.** Copy its raw Markdown, including the header markup and workflow tables, into the profile README. It uses one responsive hosted typing image and has no local file dependencies. The sibling `../github-profile-ready.zip` contains this one file. `README.static.md` supplies the same recruiting-focused text without the image.

The workflow layouts now use native Markdown tables. The user reported clipping and a stuck full-screen dialog in GitHub's Mermaid viewer. Removing Mermaid blocks prevents the README from invoking that viewer.

`preview.html` is a standalone local preview. It uses inline workflow tables and verified animated header snapshots as image data, and approximates GitHub's surrounding styles. It follows system theme and motion settings and requires no live image-service connection, JavaScript, or iframe. `preview.static.html` previews the image-free edition. The workflow tables do not use GitHub's diagram controls.

The editorial rubric and one-to-one references are in [COMPARISON.md](./COMPARISON.md). The latest work-history and header review is in [RECRUITMENT.md](./RECRUITMENT.md). Browser results are in [validation.json](./validation.json).

## What changed

- Restructured "Systems around the research" around DCGP, WillAgent, EVM Sleuth, and onchaintruth, with clear responsibilities.
- Expanded the research section from two dashboard descriptions into the concrete data build-outs: profitability scans, wallet P&L, snapshots, registry integrity, scheduled watchers, APIs, caching, and RPC failover.
- Added direct public implementation links, not just repository homepages.
- Distinguished the public onchaintruth homepage from the dashboard pipelines. Its README describes a public comparison front end with scenario assumptions and a BTC spot quote, not a private indexer.
- Kept enterprise work, C#/.NET, SQL, Security+, GymTech, the diagnostics background, and earlier projects. Detailed mathematics and older work use disclosures.
- Kept the supplied, direct first-person voice. No principal title, adoption metric, benchmark result, or reputation claim was invented.
- Restored a clickable typing header using the user's original direction, with desktop/mobile, light/dark, and reduced-motion variants. All eight variants and their eight GitHub proxy URLs were checked.
- Added resume and experience navigation, a clear engineering-role headline, and a professional-history pass using the published resume pages. Source-date inconsistencies are documented in the recruitment review; the profile uses role-based summaries.

## Evidence checked

- The user's supplied starting README and screenshots, plus [public GitHub repositories](https://github.com/addicted2crypto?tab=repositories) and [portfolio](https://williamsforeverportfolio.vercel.app).
- [DCGP](https://github.com/addicted2crypto/DCGP): local specification, implementation, and the verification script. Earlier in this session it passed 88 checks, including build/tests, self-audit, and public API checks. No core source changed for the profile task.
- [WillAgent orchestrator](https://github.com/addicted2crypto/willagent/blob/master/src/agent/agent-orchestrator.service.ts) and [tool registry](https://github.com/addicted2crypto/willagent/blob/master/src/tools/tool-registry.service.ts): ReACT, routing, typed tools, cancellation, filtering, and timeouts. Its public README has an AnonAgent title; use the WillAgent repository name for navigation.
- [hCASH scanner](https://github.com/addicted2crypto/hcash_roi/blob/master/lib/profitability-scan.js), [integrity checks](https://github.com/addicted2crypto/hcash_roi/blob/master/lib/registry-integrity.js), [data layer](https://github.com/addicted2crypto/hcash_roi/tree/master/lib), and [API routes](https://github.com/addicted2crypto/hcash_roi/tree/master/app/api). Descriptions reflect the inspected code; no independent financial-data audit is implied.
- [onchaintruth public hub](https://github.com/addicted2crypto/onchaintruth): separate scope and explicit assumptions.
- [Earlier public wallet work](https://github.com/addicted2crypto/Wallet_Slueth_Public): linked as earlier work, not presented as the current private EVM Sleuth implementation.

EVM Sleuth follows the user's current requested naming. The portfolio also uses AvaSleuth/ContractSleuth naming; no rename or equivalence is assumed. GymTech is marked in development. Credentials and professional history remain supplied/self-published information.

## Link and layout checks

Direct HTTPS requests returned HTTP 200 for:

- https://hcash.onchaintruth.xyz
- https://hcash.onchaintruth.xyz/profitability
- https://hcash.onchaintruth.xyz/wallets
- https://moat.onchaintruth.xyz/leaderboard

These establish page reachability, not live data freshness or correctness. The root onchaintruth.xyz address previously returned a certificate hostname mismatch from this environment; the profile uses working dashboard subdomains and the hub's public repository.

The final animated preview passed thirty-two viewport/theme/motion/disclosure scenarios with no page-level horizontal overflow. The header loaded from its embedded snapshot in every case, the intended responsive variant was selected, all seven DCGP rows and four research rows were visible, and local navigation resolved. Neither workflow table needed nested scrolling. There were no frames, dialogs, diagram controls, or scripts. The previews use embedded header data, with no external image fetch required.

## Optional custom-artwork edition

`README.with-assets.md` contains the same professional/project copy with the original SVG artwork replacing the animated strip and workflow tables. Its preview is `preview.with-assets.html`. The sibling `../github-profile-artwork.zip` packages that edition as `README.md` plus the ten SVG files under `assets/`.

**This optional edition requires uploading both the README and the assets folder.** Pasting its README alone will leave its relative image references unresolved. The default `README.md` avoids that requirement.

Both ZIPs are compared byte-for-byte with their respective sources. The default edition's header uses verified absolute image URLs, so it does not require the relative assets that caused the original missing-image issue. That enhancement still relies on a third-party image service; future uptime is not guaranteed. The static edition removes the image entirely.

[HARDRULES.md GIT-001](../../HARDRULES.md) prohibits remote pushes. Publication remains with the repository owner.
