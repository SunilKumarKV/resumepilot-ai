# Resume sharing and data lifecycle

Open an immutable saved version in Resume Editor. Review the same content component recipients see, select 1 hour, 24 hours or 7 days, and explicitly enable PDF and DOCX downloads if needed. The link is shown once. Active links can be revoked independently. Already downloaded copies cannot be recalled.

The bearer secret contains 256 random bits. PostgreSQL stores its SHA-256 digest and the version reference. A URL fragment carries the secret to the browser and the page removes it after reading. The browser sends the secret only in the body of a no-store POST. The recipient gets the builder snapshot, expiration time and download permission. The API checks access before rendering and again before delivering a download. Placement-cell reports retain their separate authenticated permissions.

Share pages and API responses use no-index, no-store and no-referrer headers. Standard access logs see constant paths. Keep request and response body capture disabled for share endpoints and avoid any analytics that reads fragments, form inputs or network requests. Sharing URLs should be sent over HTTPS in production.

## Document scanning

PDF and DOCX intake for Resumes and Jobs calls the same in-memory scanning adapter before parsing. Configure a private ClamAV daemon with `CLAMD_HOST`, optional `CLAMD_PORT` (3310) and `UPLOAD_SCAN_TIMEOUT_MS` (5000). Keep the daemon off the public internet and configure its ingestion limit to accept the 5 MiB application upload limit. Set `UPLOAD_SCAN_REQUIRED=true` to reject uploads when the scanner is missing. When a daemon is configured, failures reject the upload regardless of that flag. Signatures and scanner health are deployment responsibilities. Local defaults leave scanning disabled unless a daemon is configured. The tests use synthetic clean, infected and unavailable results.

The app holds upload bytes in memory, clears its buffer after success or failure, and does not write temporary files. Scanner signatures, responses, document contents and user data are excluded from application logs. The deployed scanner endpoint, private network, signature updates and fail-closed settings require verification before claiming production coverage.

## Deletion, consent and retention

Uploaded filenames, format, size, extracted text, reviewed analysis, drafts and version snapshots are stored in PostgreSQL. The original binary is released after processing. The [privacy page](../apps/web/src/app/data-privacy/page.tsx) describes the input sent by each optional AI action. Each explicit request records only provider and action, actor ID, policy version and timestamp. Consent is per action. No standing permission is stored to revoke.

Successful share creation, revocation and deletion emit minimal database audit events. There is no public audit endpoint. Restrict database audit access to authorized operators. Account deletion clears actor references on previously recorded events and stores an anonymous deletion event. Records contain no bearer tokens, file contents, contact details, resource IDs or raw provider input.

Share access expires without a scheduler. Expired or revoked digest rows remain until their version or account is removed. Drafts, analyses and audit metadata have no automatic retention period in the app. Deleting a root resume cascades through linked versions, analyses, share links and reports. Application records remain with the deleted resume reference cleared. Account deletion cascades through owned records. Backup copies follow the hosting operator's retention policy and are outside the live database deletion transaction.

Production scanner connectivity, hosted HTTPS, database and backup encryption, backup retention and restore procedures, and any scheduled pruning of expired links or audit metadata require target-environment evidence. No hosting retention period has been verified in this PR.
