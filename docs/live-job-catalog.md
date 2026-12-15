# Live Jobs

Open **Placement Cell**, choose **Manage** for your cell, and create a campus listing. Enter the original job details and any available company, location, work mode, employment type, application URL, or dates. Leave unknown fields blank. Zero years means entry-level, while a blank experience field means unspecified.

Publish the listing to expose it to active student members. Candidates can open **Browse live jobs** from Jobs, use **Apply on source** when an application URL is supplied, or open Compare. Closing dates are inclusive UTC dates. Expired listings disappear from discovery and cannot be used for a new comparison or application; the next coordinator catalog read records them as closed. Use **Close** to stop discovery early or **Archive** to retire a listing. Saved comparisons and application records preserve their historical data.

## External feeds

External sync is pending feed access and republication permission. Coordinator listings are the active live source. The server-side `JobSourceAdapter` contract accepts cancellable checks and returns normalized listings, completeness, and safe error codes. No provider credentials or scheduling are configured.

After approving the first provider, register its adapter on the API server and inject credentials through the deployment secret store. Upsert by source and external ID. Link duplicate identities only on a namespaced shared ID or a canonical application URL, keeping campus access boundaries intact. Persist the last successful check and distinguish partial batches from complete ones. Treat omitted rows as unchanged, process explicit closures and expiration, and test synthetic fixtures before enabling the schedule.
