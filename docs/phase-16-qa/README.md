# Phase 16 visual QA

The sweep captures 23 route states at 375, 768 and 1,280 CSS pixels in light
and dark, using a local production web build and a disposable PostgreSQL
database. It uses the fake AI provider and a synthetic resume and account.
The JPEGs show the viewport at each state. The add-job and billing images
scroll to the relevant panel.

Across 138 captures, the sweep detected no horizontal page overflow,
elements extending past the viewport horizontally, clipped text, missing
image alt attributes, or axe violations in the captured states. The initial
sweep found duplicate landmark labels on Sample comparison. The skills
breakdown now has a distinct label from the gap groups.

On the 84 comparable phone and tablet states, the count of elements
reported below 44 px dropped from 954 to 348. Remaining findings include
inline links, compact standalone links, checkbox inputs, chart controls
and editor actions. The report measures element bounds and does not infer
the effective tap area of associated labels or adjacent targets. See
[the per-state report](findings.json) for the remaining targets.

To regenerate, run the built API and web app on loopback with the API
configured for a disposable `rp16_qa` or `resumepilot` database,
`AI_PROVIDER=fake`, and test mode. Apply migrations first. Set
`SHOW_SAMPLE_CONTENT=true` to include the sample route and configure the
web build to proxy to the local API. Then run the sweep with the same
`DATABASE_URL` used by the API.

```sh
QA_BASE_URL=http://localhost:33009 node scripts/visual-sweep.mjs
```

The fixture is deleted after the run. These captures establish local
layout and automated accessibility evidence for the listed states.
