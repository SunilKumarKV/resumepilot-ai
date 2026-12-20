# Mobile Lighthouse results

Measured on **December 16, 2026** against the local production build. Both routes used Lighthouse 13.8.0, Playwright Chromium 149.0.7827.55, the default simulated mobile throttling, and a configured indexable HTTPS origin in the build environment. The browser connected to the local Next.js server.

| Route | Performance | Accessibility | SEO | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Landing page `/` | 99 | 100 | 100 | 1.06 s | 114 ms | 0.000 |
| Sample comparison `/sample-comparison` | 99 | 100 | 100 | 0.76 s | 134 ms | 0.000 |

The table reports the median of three sequential runs for each metric. All three runs on both routes scored 99 for performance and 100 for accessibility and SEO. An earlier sample run taken while the browser regression suite was running scored 67 and recorded a 6.66-second main-thread task that Lighthouse could not attribute. That anomaly did not recur in the isolated runs.

These are lab measurements. The targets for this phase were 90 for performance and 95 for accessibility and SEO.

To reproduce, set `PUBLIC_SITE_URL` and `WEB_INDEXABLE=true` in the web build environment, then start the production build. Run these commands with Lighthouse 13.8.0 and Chromium 149 available, leaving mobile throttling at its defaults.

```sh
lighthouse http://localhost:3000/ --only-categories=performance,accessibility,seo
lighthouse http://localhost:3000/sample-comparison --only-categories=performance,accessibility,seo
```

## Phase 12 landing recheck

Measured on **December 20, 2026** on the local production build with Lighthouse 13.8.0, Chromium 149.0.7827.55, and default simulated mobile throttling. Both builds used the same indexable HTTPS site setting and ran on localhost. The reference was rebuilt from `3693f3a`, the commit that recorded the original results. The paired candidate used `f32acdd` plus idle scheduling for the demo. The final candidate adds the non-blocking first-load indicator, which preserves the original HTTP status for private report pages.

| Landing build | Performance runs | Median performance | Accessibility | SEO | Median LCP | Median TBT | CLS |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| December 16 result | 99, 99, 99 | 99 | 100 | 100 | 1.06 s | 114 ms | 0.000 |
| December 20 reference rebuild | 94, 99, 80 | 94 | 100 | 100 | 1.09 s | 288 ms | 0.000 |
| December 20 paired candidate | 97, 99, 91 | 97 | 100 | 100 | 1.08 s | 194 ms | 0.000 |
| December 20 final candidate | 94, 94, 82 | 94 | 100 | 100 | 1.07 s | 290 ms | 0.000 |

The paired runs alternated reference and candidate with fresh browser sessions and no browser test suite running. The final candidate was measured separately after the splash fix and matched the same-host reference median. Every measurement stayed below the 0.1 CLS limit. Neither the reference rebuild nor the final candidate reproduced the historical 99 performance median. Confirmation against the published score remains open. An earlier isolated set before the idle deferral scored 69, 96, and 86. Lighthouse attributed the 69 to a 5.02-second task it could not identify. Sample comparison was outside this recheck.
