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
