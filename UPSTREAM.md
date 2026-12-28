# Upstream provenance

Source: https://github.com/NHNam1306/VN_VTON

Snapshot: `768ea6ecd01e88146b0645d9ebd056d878d4a9f4` (2026-11-11).

Try-oh starts from this snapshot and is developed separately. Original contributors retain attribution. All 313 imported files were checked against the source Git blob hashes before changes.

The snapshot contains no root LICENSE file. This import does not assign a new license to the source author's work. Confirm redistribution and commercial terms with the source owner before a commercial release. Dependencies, model weights and AI services retain their own terms.


## Upstream sync

- Integrated the changes from the 17 commits up to [e5bea3a](https://github.com/NHNam1306/VN_VTON/commit/e5bea3a1ed31f1ef58d0b8d071e3b17c884f131e) using the initial snapshot as the merge base.
- Try-oh keeps its own app identifier, deep links, private storage and generation receipts. Source migrations 011–014 are numbered 013–016 here to preserve the already applied migration checksums.
- [Design examples](docs/design-system/README.md) retain the original Fitsy name and attribution.

## Sync from the current Fitsy product

- Web, API and mobile source were synchronized from `VTON-Fitsy/Fitsy` at commit `b5d9578582daaee44ce4e2bb1659abec3b5d577a`.
- Try-oh keeps its own repository identity, app name, URL scheme, bundle identifiers, EAS settings and existing applied migrations.
- Existing migration files remain unchanged. New schema changes are appended as migrations 026 to 052. Product migrations whose feature already exists under Try-oh's earlier numbering were not copied over their applied history.
- `public/try-oh-test.html` is a static entry point for the main web smoke checklist and the live application.
