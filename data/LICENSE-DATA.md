# Dataset licences

Recorded per project policy: every dataset checked before use, findings written down.

## Open Beauty Facts — USED

- **What:** product names, brands, categories, INCI ingredient lists for the committed
  catalog (`packages/knowledge/data/catalog.json`, entries with `source: "open-beauty-facts"`).
- **Licence:** Open Database License (ODbL) 1.0 — attribution + share-alike on the database.
- **Compliance:** attribution string embedded in the catalog file and shown in-app on the
  routine screen. The catalog subset remains under ODbL; this repo is public, satisfying
  share-alike. No product images are rehosted (images were never fetched).

## Seed product set — USED

Hand-written abbreviated key-ingredient lists for 15 well-known products, for slot
coverage. Facts (ingredient presence) are not copyrightable; no retailer text is copied.
Ratings/review counts left `null` rather than fabricated.

## ACNE04 / ACNE-ECL and similar dermatology datasets — RECORDED, NOT USED

- Research/non-commercial licences, access often request-gated, known skin-tone skew.
- Training the learned acne detector on them is compatible with this portfolio build but
  **forecloses commercialisation permanently**. Decision deferred; the M1 acne detector is
  classical CV (no training data).

## Face images

No face images of real people exist in this repository. Tests and the calibration
methodology demo use a synthetic face generator (`packages/vision/src/synthetic.ts`).
Real calibration photos stay in the git-ignored `calibration-photos/` directory.
