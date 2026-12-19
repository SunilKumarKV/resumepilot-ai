# Production feature audit

Baseline: `ad2744edfecfa0daef9e743ceece64180c723c14` on `main`. Global IDs follow the order of the 235 roadmap items, which restart numbering in each section. Statuses reflect source and configuration evidence at the baseline. Deployment verification requires access to the named environment.

Baseline totals: 85 implemented in code, 56 partial, 88 missing, 6 requiring environment verification.

The 17 numbered sections were reconciled against the original *ResumePilot AI – Production-Level Project Implementation Roadmap*. Each of the 235 feature titles matches its original position, with no gaps or duplicate global IDs. The implementation phases and summary checklists after section 17 do not define additional feature IDs.

## 1. Core Resume Management

Accounts, profiles, resumes, and analysis modules. PDF ingestion, contact detection, and draft revisions exist. DOCX upload, full personal-field extraction, and comprehensive version history remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 1 | User registration and login | Implemented in code |
| 2 | User profile management | Implemented in code |
| 3 | Resume upload (PDF, DOCX) | Partial |
| 4 | Resume text extraction | Implemented in code |
| 5 | Resume parsing into structured JSON | Implemented in code |
| 6 | Personal information extraction | Partial |
| 7 | Education details extraction | Implemented in code |
| 8 | Work experience extraction | Implemented in code |
| 9 | Skills extraction | Implemented in code |
| 10 | Projects and certifications extraction | Implemented in code |
| 11 | Multiple resume management | Implemented in code |
| 12 | Resume version history | Partial |
| 13 | Resume editing and updating | Implemented in code |
| 14 | Resume deletion and archive functionality | Partial |

## 2. AI-Powered Resume Analysis

Analysis, matching, readability and readiness services. ATS diagnostics and job-specific suggestions exist. Editorial quality, grammar, action verbs, and a consolidated strengths report need work.

| ID | Feature | Baseline |
| --- | --- | --- |
| 15 | AI-based resume analysis | Implemented in code |
| 16 | Resume quality scoring (0–100) | Partial |
| 17 | ATS compatibility scoring | Implemented in code |
| 18 | Keyword optimization analysis | Partial |
| 19 | Missing skills identification | Implemented in code |
| 20 | Grammar and spelling detection | Missing |
| 21 | Weak sentence identification | Missing |
| 22 | Achievement-based content suggestions | Partial |
| 23 | Action verb recommendations | Missing |
| 24 | Resume formatting analysis | Partial |
| 25 | Section completeness validation | Implemented in code |
| 26 | Professional summary evaluation | Partial |
| 27 | Experience relevance analysis | Partial |
| 28 | Resume improvement recommendations | Partial |
| 29 | Resume strengths and weaknesses report | Missing |
| 30 | AI-generated improvement suggestions | Implemented in code |

## 3. Job Description Analysis

Jobs module and validated structured fields. Candidates paste descriptions and enter requirements. Automatic extraction from job content and document upload remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 31 | Job description upload | Partial |
| 32 | Job description text extraction | Partial |
| 33 | Job role identification | Missing |
| 34 | Required skills extraction | Missing |
| 35 | Preferred skills extraction | Missing |
| 36 | Experience requirements extraction | Missing |
| 37 | Education requirements extraction | Missing |
| 38 | Job responsibilities extraction | Missing |
| 39 | Industry and domain identification | Missing |
| 40 | Job description keyword extraction | Missing |

## 4. AI Resume–Job Matching Engine

Matching score, evidence, gaps, shortlist, and resume ranking. Required/preferred skill gaps exist. Education matching, broader keyword extraction, and embeddings remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 41 | Resume and job description comparison | Implemented in code |
| 42 | Resume-job match percentage | Implemented in code |
| 43 | Skills matching analysis | Implemented in code |
| 44 | Missing keyword detection | Partial |
| 45 | Experience relevance matching | Implemented in code |
| 46 | Education relevance matching | Missing |
| 47 | Technical skill gap analysis | Implemented in code |
| 48 | Semantic similarity matching using embeddings | Missing |
| 49 | Job-specific resume recommendations | Implemented in code |
| 50 | Match explanation with supporting evidence | Implemented in code |
| 51 | Match score breakdown | Implemented in code |
| 52 | Multiple job comparison | Implemented in code |
| 53 | Job-specific resume ranking | Implemented in code |

## 5. AI Resume Optimization

Tailoring and Project Coach. Drafts support review, manual edits and fact checks. Skills-section suggestions and a general keyword workflow remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 54 | AI-generated professional summary | Implemented in code |
| 55 | Job-specific resume rewriting | Implemented in code |
| 56 | Experience bullet point optimization | Implemented in code |
| 57 | ATS-friendly keyword insertion suggestions | Partial |
| 58 | Skills section optimization | Missing |
| 59 | Project description enhancement | Implemented in code |
| 60 | Achievement quantification suggestions | Partial |
| 61 | Resume content personalization | Implemented in code |
| 62 | Job-specific resume tailoring | Implemented in code |
| 63 | Before-and-after content comparison | Implemented in code |
| 64 | Accept/reject AI suggestions | Implemented in code |
| 65 | Human-in-the-loop editing | Implemented in code |
| 66 | AI hallucination and factual consistency checks | Partial |

## 6. Resume Builder

Resume editor and document routes. PDF generation and downloads exist. Template selection, live layout tools, DOCX export and secure resume-sharing links remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 67 | Multiple professional resume templates | Partial |
| 68 | ATS-friendly resume templates | Partial |
| 69 | Drag-and-drop resume editor | Missing |
| 70 | Real-time resume preview | Missing |
| 71 | Section reordering | Missing |
| 72 | Custom font and color settings | Partial |
| 73 | Multiple resume layouts | Partial |
| 74 | PDF resume generation | Implemented in code |
| 75 | DOCX resume generation | Missing |
| 76 | Resume download | Implemented in code |
| 77 | Resume sharing through secure links | Missing |
| 78 | Resume duplication | Partial |
| 79 | Resume export and import | Partial |

## 7. AI Interview Preparation

Interview practice generates role-specific technical and behavioral prompts with answer outlines. Dedicated HR and STAR workflows, mock sessions, evaluation and a preparation plan remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 80 | Job-specific interview question generation | Implemented in code |
| 81 | Technical interview questions | Implemented in code |
| 82 | HR interview questions | Partial |
| 83 | Behavioral interview questions | Implemented in code |
| 84 | STAR-based answer suggestions | Partial |
| 85 | AI mock interview | Missing |
| 86 | Interview answer evaluation | Missing |
| 87 | Communication improvement suggestions | Missing |
| 88 | Technical knowledge gap identification | Missing |
| 89 | Interview preparation score | Missing |
| 90 | Personalized interview preparation roadmap | Missing |

## 8. AI Career Assistant

Job-gap guidance offers limited learning prompts. Career chat, salary data, goal tracking and learning plans are missing.

| ID | Feature | Baseline |
| --- | --- | --- |
| 91 | AI career chatbot | Missing |
| 92 | Career path recommendations | Missing |
| 93 | Skill gap identification | Partial |
| 94 | Learning resource recommendations | Missing |
| 95 | Role transition recommendations | Missing |
| 96 | Career growth suggestions | Missing |
| 97 | Salary insights based on role and experience | Missing |
| 98 | Career goal tracking | Missing |
| 99 | Personalized learning roadmap | Missing |
| 100 | Certification recommendations | Missing |

## 9. Job Search and Application Tracking

Live jobs, Applications and Job Alerts. Campus publishing works and an external-source contract exists. External sync, interview calendars and comprehensive application outcome analytics remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 101 | Job search dashboard | Implemented in code |
| 102 | Job listing integration through authorized APIs | Partial |
| 103 | Job filtering by location | Implemented in code |
| 104 | Job filtering by experience | Implemented in code |
| 105 | Job filtering by skills | Implemented in code |
| 106 | Save jobs | Implemented in code |
| 107 | Track job applications | Implemented in code |
| 108 | Application status management | Implemented in code |
| 109 | Interview schedule management | Missing |
| 110 | Job deadline reminders | Implemented in code |
| 111 | Application history | Implemented in code |
| 112 | Job-specific resume association | Implemented in code |
| 113 | Application success analytics | Partial |

PR 29 adds paginated fixture ingestion and repeat, partial, expiry, closure and overlap tests for #102. That item remains partial until a named provider grants feed access and republication permission and its live adapter is verified. #109 now has private scheduling, rescheduling and cancellation, with timezone validation and an in-app reminder through the opt-in worker (#110). #108 and #111 now include confirmed outcomes and a private change history. #113 has private outcome counts that exclude practice records. Historical conversion rates and cohort analytics remain partial. #112 continues to use the selected resume version and its existing deletion behavior. The baseline column retains the original audit statuses.

## 10. Production-Level Backend Architecture

NestJS modules, session and Origin guards, error filter, job-alert worker, Prisma and upload limits. Opaque sessions are deployed in code. JWT, refresh rotation, API versioning, async AI, and OpenAPI need dedicated work.

| ID | Feature | Baseline |
| --- | --- | --- |
| 114 | REST API architecture | Implemented in code |
| 115 | Modular backend architecture | Implemented in code |
| 116 | Authentication and authorization | Implemented in code |
| 117 | JWT-based authentication | Missing |
| 118 | Refresh token rotation | Missing |
| 119 | Role-based access control | Partial |
| 120 | Request validation | Implemented in code |
| 121 | Centralized exception handling | Implemented in code |
| 122 | API versioning | Missing |
| 123 | Rate limiting | Partial |
| 124 | Background job processing | Implemented in code |
| 125 | Async AI processing | Missing |
| 126 | File upload validation | Implemented in code |
| 127 | Secure file storage | Partial |
| 128 | API documentation using Swagger/OpenAPI | Missing |
| 129 | Database indexing and query optimization | Partial |
| 130 | Database migration management | Implemented in code |

## 11. AI/LLM Engineering

Gemini and fake providers, task prompts and validated structured responses exist. Embeddings, retrieval, fallbacks, accounting, evaluation, version registry and AI telemetry remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 131 | LLM integration (OpenAI or other providers) | Implemented in code |
| 132 | Prompt engineering framework | Partial |
| 133 | Structured JSON output generation | Implemented in code |
| 134 | LLM response validation | Implemented in code |
| 135 | Embedding generation | Missing |
| 136 | Vector database integration | Missing |
| 137 | Semantic search | Missing |
| 138 | Retrieval-Augmented Generation (RAG) | Missing |
| 139 | LLM fallback mechanism | Missing |
| 140 | Token usage tracking | Missing |
| 141 | AI response caching | Missing |
| 142 | Model selection based on task complexity | Missing |
| 143 | Prompt version management | Missing |
| 144 | AI evaluation framework | Missing |
| 145 | Hallucination monitoring | Missing |
| 146 | LLM latency monitoring | Missing |
| 147 | AI cost optimization | Missing |

## 12. Security and Privacy

Account lifecycle, ownership and private response rules, upload validation, and minimal error reporting. Hosting encryption and TLS require deployment evidence. Durable consent, retention enforcement, audit logs and malware scanning remain gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 148 | Password hashing | Implemented in code |
| 149 | Secure authentication | Implemented in code |
| 150 | Input sanitization | Partial |
| 151 | SQL injection prevention | Implemented in code |
| 152 | XSS protection | Partial |
| 153 | CSRF protection where applicable | Implemented in code |
| 154 | Secure API access | Implemented in code |
| 155 | File type and file size validation | Implemented in code |
| 156 | Malware scanning for uploaded files | Missing |
| 157 | Encryption at rest | Environment verification |
| 158 | HTTPS and TLS | Environment verification |
| 159 | Sensitive data masking in logs | Partial |
| 160 | User data isolation | Implemented in code |
| 161 | Account deletion | Implemented in code |
| 162 | Resume data deletion | Implemented in code |
| 163 | Data retention policies | Partial |
| 164 | Privacy consent management | Partial |
| 165 | Audit logging | Missing |

## 13. Admin Dashboard and Analytics

Placement and health modules offer limited operational views and monitoring hooks. A platform-wide admin console and management workflows are missing.

| ID | Feature | Baseline |
| --- | --- | --- |
| 166 | Admin dashboard | Missing |
| 167 | User management | Missing |
| 168 | Subscription management | Missing |
| 169 | Resume processing analytics | Missing |
| 170 | AI usage analytics | Missing |
| 171 | API request analytics | Missing |
| 172 | Failed processing monitoring | Partial |
| 173 | User activity monitoring | Partial |
| 174 | System health monitoring | Partial |
| 175 | Model performance analytics | Missing |
| 176 | Feedback management | Missing |
| 177 | Prompt management | Missing |
| 178 | Feature configuration management | Missing |

## 14. Subscription and Payment Integration

No billing models or payment modules. Plan and entitlement models, renewal, invoices, AI quotas, gateway sandbox integration and live credentials are separate work.

| ID | Feature | Baseline |
| --- | --- | --- |
| 179 | Free subscription plan | Missing |
| 180 | Premium subscription plan | Missing |
| 181 | Monthly and yearly billing | Missing |
| 182 | Payment gateway integration | Missing |
| 183 | Razorpay integration for India | Missing |
| 184 | Stripe integration for international payments | Missing |
| 185 | Subscription renewal | Missing |
| 186 | Payment history | Missing |
| 187 | Invoice generation | Missing |
| 188 | Usage-based AI limits | Missing |
| 189 | Subscription cancellation | Missing |
| 190 | Payment failure handling | Missing |

## 15. Testing and Quality Assurance

API tests, web component tests, Playwright, and CI. Synthetic fixtures and schema checks cover some AI and parsing behaviors. Quality benchmarks, load, stress and broader defensive verification are gaps.

| ID | Feature | Baseline |
| --- | --- | --- |
| 191 | Unit testing | Implemented in code |
| 192 | Integration testing | Implemented in code |
| 193 | API testing | Implemented in code |
| 194 | Frontend component testing | Implemented in code |
| 195 | End-to-end testing | Implemented in code |
| 196 | Authentication testing | Implemented in code |
| 197 | File upload testing | Implemented in code |
| 198 | AI output evaluation | Partial |
| 199 | Resume parsing accuracy testing | Partial |
| 200 | ATS scoring evaluation | Implemented in code |
| 201 | Load testing | Missing |
| 202 | Stress testing | Missing |
| 203 | Security testing | Partial |
| 204 | Regression testing | Implemented in code |

## 16. DevOps and Production Deployment

Dockerfile, Compose, GitHub Actions, Render and Vercel config, health endpoints and monitoring hook. Hosted deployment, database, ingress/TLS, backups and rollback need environment evidence. Redis and object storage are missing.

| ID | Feature | Baseline |
| --- | --- | --- |
| 205 | Docker containerization | Implemented in code |
| 206 | Docker Compose for local development | Implemented in code |
| 207 | CI/CD pipeline | Implemented in code |
| 208 | GitHub Actions integration | Implemented in code |
| 209 | Development, staging, and production environments | Partial |
| 210 | Cloud deployment (AWS/Azure/GCP) | Environment verification |
| 211 | Managed database deployment | Environment verification |
| 212 | Redis deployment | Missing |
| 213 | Object storage integration | Missing |
| 214 | Nginx or managed ingress | Partial |
| 215 | Domain and SSL configuration | Environment verification |
| 216 | Centralized application logging | Partial |
| 217 | Error tracking | Partial |
| 218 | Performance monitoring | Partial |
| 219 | Automated database backups | Environment verification |
| 220 | Disaster recovery strategy | Partial |
| 221 | Horizontal scaling | Missing |
| 222 | Health checks and readiness probes | Implemented in code |
| 223 | Zero-downtime deployment strategy | Partial |

## 17. Advanced AI Features

Existing task-specific AI modules provide some behavior. Agent orchestration and continuous evaluation are missing. Candidate review and contextual recommendations already exist.

| ID | Feature | Baseline |
| --- | --- | --- |
| 224 | Multi-agent AI architecture | Missing |
| 225 | Resume analyzer agent | Partial |
| 226 | Job analyzer agent | Missing |
| 227 | Resume optimizer agent | Partial |
| 228 | Career advisor agent | Partial |
| 229 | Interview preparation agent | Partial |
| 230 | Agent orchestration workflow | Missing |
| 231 | Human approval checkpoints | Implemented in code |
| 232 | Context-aware AI recommendations | Implemented in code |
| 233 | Personalized resume intelligence | Partial |
| 234 | AI-powered career insights | Missing |
| 235 | Continuous evaluation of AI agents | Missing |

## Baseline evidence spot-check

Paths refer to the baseline source above. Environment-dependent rows require direct evidence from the named deployment.

| Section | Evidence checked |
| --- | --- |
| 1 | [Resume routes](../apps/api/src/resumes/resumes.module.ts) accept PDF uploads and store extracted text. The [version editor](../apps/api/src/documents/documents.module.ts) publishes revisions explicitly. |
| 2 | [Readiness](../apps/api/src/resumes/readiness.ts) scores parser signals. [Analysis](../apps/api/src/analysis/analysis.service.ts) extracts facts and supports review. The readiness score covers readability rather than editorial quality. |
| 3 | [Job routes](../apps/api/src/jobs/jobs.module.ts) accept pasted text and explicit requirement fields. Automatic requirement extraction remains missing. |
| 4 | [Scoring](../apps/api/src/matching/score.ts), [experience](../apps/api/src/matching/experience.ts), and [shortlisting](../apps/api/src/matching/shortlist.ts) support deterministic matching and ranking. |
| 5 | [Tailoring](../apps/api/src/analysis/tailoring.ts) grounds drafts in known facts and the [workspace](../apps/web/src/app/compare/workspace/workspace.tsx) supports candidate decisions. These safeguards cover the task-specific flow. |
| 6 | [Document routes](../apps/api/src/documents/documents.module.ts) generate PDF downloads from structured drafts. A selectable template library remains missing. |
| 7 | [Interview practice](../apps/api/src/analysis/interview-practice.ts) supports question generation and outlines. It has no answer-grading workflow. |
| 8 | [Match gaps](../apps/api/src/matching/gaps.ts) suggest next steps for specific requirements. A career planning workflow remains missing. |
| 9 | [Applications](../apps/api/src/applications/applications.module.ts) track stages and resume references. The [source adapter contract](../apps/api/src/jobs/source-adapter.ts) does not activate an external feed. |
| 10 | [Application modules](../apps/api/src/app.module.ts), [session guards](../apps/api/src/accounts/session.service.ts), and [throttling](../apps/api/src/accounts/attempt-limit.ts) support the modular API. Rate limits are process-local. |
| 11 | [AI providers](../apps/api/src/analysis/providers.ts) and [schema validation](../apps/api/src/analysis/schema.ts) support structured calls. Usage tracking and retrieval remain missing. |
| 12 | [Account lifecycle](../apps/api/src/accounts/account-lifecycle.ts) handles deletion. [Origin validation](../apps/api/src/accounts/origin.guard.ts) protects cookie-backed writes. Hosting encryption and TLS need deployment evidence. |
| 13 | [Placement](../apps/api/src/placement) and [health](../apps/api/src/health) cover scoped operations and probes. A platform admin console remains missing. |
| 14 | The [Prisma schema](../apps/api/prisma/schema.prisma) defines no billing, subscription, or invoice records. |
| 15 | [API tests](../apps/api/test), [web component tests](../apps/web/tests), and [browser tests](../e2e) cover feature behavior. Load and stress suites remain missing. |
| 16 | [CI](../.github/workflows/ci.yml), [Compose](../compose.yaml), and hosting configuration establish build and deploy paths. [Release verification](release-verification.md) tracks hosted checks separately. |
| 17 | [Analysis](../apps/api/src/analysis/analysis.service.ts) provides individual AI tasks and review checkpoints. Multi-agent orchestration and continuous evaluation remain missing. |

## Changes in PR 23

**Feature #14 is complete in this PR.** The baseline row stays Partial because deletion already existed and reversible archiving was absent at the baseline. The active library hides archived resumes. The owner can preview and restore them, and existing saved comparisons and application references remain readable. A saved report links to the archived resume when it needs restoration before running the comparison again.

## Changes in PR 24

- **#3 complete.** The [private upload route](../apps/api/src/resumes/resumes.module.ts) validates PDF and DOCX and stores the detected format. The existing baseline row stays Partial.
- **#4 extended.** The [DOCX worker](../apps/api/src/resumes/docx.worker.mjs) extracts main-document paragraphs, list text and table cells under explicit ZIP, text and time limits. [Synthetic fixtures and tests](../apps/api/test/resumes.test.mjs) cover extraction and failed uploads.
- **#6 remains Partial.** The private preview shows detectable email and phone values. Full personal-information extraction, including names and addresses, remains outside this change. The [analysis redaction flow](../apps/api/src/analysis/schema.ts) filters contact information before provider calls.
- **#155 extended.** PDF and DOCX are validated against their declared extensions and capped at 5 MiB. Legacy uploads and generated PDF versions are preserved by the format migration. The original audit totals remain unchanged.

## Changes in PR 25

Baseline rows and totals are unchanged. These updates apply to candidate-owned Jobs.

| IDs | PR 25 status and verification |
| --- | --- |
| 31–32 | Complete for PDF and DOCX. [Upload and preview routes](../apps/api/src/jobs/jobs.module.ts) reuse local bounded document extraction. Tests cover both formats and Origin enforcement. |
| 33–35 | Implemented in code. The [review validator](../apps/api/src/jobs/job-analysis.ts) checks title and skill excerpts. A skill with ambiguous wording stays out of scoring fields until the candidate reviews it. |
| 36 | Implemented in code. Tests cover zero, unspecified minimum, ranges and alternative qualifications. Ambiguous descriptions retain their source wording for manual review. |
| 37–40 | Implemented in code. Education, responsibilities, industry and keywords retain excerpt-backed drafts and editable saved review notes. They do not change the current scoring rules. |

The [API tests](../apps/api/test/jobs.test.mjs) cover the fake provider, invalid or unsupported output, private saving, and manual entry with AI disabled. Live Gemini output quality was not part of local verification.

## Changes in PR 26

The original baseline counts remain unchanged. See the [Resume Quality rubric and matching policy](resume-quality-matching.md) for the worked examples and limits.

| IDs | PR 26 evidence and remaining coverage |
| --- | --- |
| 15–19 | Structured analysis and ATS Readiness remain separate. Resume Quality scores section and contribution signals; the reviewed keyword breakdown explains evidenced and unevidenced terms. Broader keyword optimization remains partial. |
| 20–23, 26, 28–30 | Optional [editorial feedback](../apps/api/src/analysis/resume-quality.ts) covers selected grammar and wording patterns, action phrasing, summaries and requests for verifiable outcomes. It explains strengths and prioritized improvements. Comprehensive copyediting, spelling detection, and a complete action-verb recommendation system remain partial. |
| 24–25, 27 | The quality review adds text signals and recognizes academic work. Layout analysis remains partial; relevant experience scoring keeps its existing dated-evidence rules. |
| 31–40 | PR 25 intake and extraction remain the source of candidate-reviewed job fields. Matching now consumes reviewed education and keywords. |
| 41–47, 49–53 | [Matching evidence](../apps/api/src/matching/reviewed-evidence.ts) checks education, explicit alternatives and keywords without contributing numeric weight. [Tests](../apps/api/test/resume-quality.test.mjs) cover fresher evidence, ambiguity and aliases. The existing scoring and recommendation routes retain policy 1.0.0, and history tests verify stable snapshots. |
| 48 | Semantic matching and embeddings remain scheduled for PR 34. |

## Changes in PR 27

The original baseline totals are unchanged. See [Resume builder and exports](resume-builder.md) for the workflows and rendering differences.

| IDs | PR 27 evidence and remaining coverage |
| --- | --- |
| 11–13 | The private [builder](../apps/web/src/app/resume-editor) creates independent drafts, imports reviewed profiles, and duplicates resumes. Saved snapshots preserve order, settings and timestamps. Restoring makes a new version. Revision checks protect existing drafts. |
| 54–66 | The builder carries candidate-approved tailoring wording and approved project bullets into editable drafts. The existing tailoring and editorial review workflows supply the candidate-approved inputs. General keyword insertion and broader optimization coverage stay partial. |
| 67–73 | Two templates, a live preview, keyboard section and entry ordering, and supported typography and accent settings are available. Drag-and-drop ordering and unrestricted layout controls remain outside this change. |
| 74–76, 78–79 | [Private export routes](../apps/api/src/documents/resume-editor.controller.ts) render the selected snapshot as selectable-text PDF and Word DOCX. [Tests](../apps/api/test/features.test.mjs) cover older snapshots, preserved URL links, access checks, and DOCX re-import. |
| 77 | Secure sharing links remain scheduled for PR 28. |

## Changes in PR 28

The original baseline totals are unchanged. [Resume sharing and data lifecycle](resume-sharing-privacy.md) records deployment dependencies.

| IDs | PR 28 status and evidence |
| --- | --- |
| 77 | Implemented. [Share routes](../apps/api/src/privacy/shares.module.ts) bind digest-only links to one saved version and enforce expiry, revocation and download permissions. Chromium covers a signed-out view and revoked access. |
| 148–155, 159–160 | Existing password, session, Origin and ownership controls remain in place. Public responses contain only a deliberately shared snapshot. URL fragments, no-referrer headers and no-store responses reduce disclosure. |
| 156 | Scanner integration implemented through the [shared upload adapter](../apps/api/src/resumes/document-scanner.ts). Synthetic rejection and outage tests pass. Production ClamAV configuration and signature freshness require verification. |
| 157–158 | Encryption at rest and hosted TLS require deployment evidence. |
| 161–162 | Deletion invalidates share links through database cascades. Verification covers version and account deletion and existing report/application behavior. |
| 163 | Live database behavior is documented. Deployment backup periods, restore procedures and scheduled pruning remain unverified. |
| 164–165 | Versioned per-action consent and minimal database audit events are implemented. Verify operator access and retention in deployment. |


## Changes in PR 30

| IDs | Implementation evidence |
| --- | --- |
| 80–83 | The [question generator](../apps/api/src/analysis/interview-practice.ts) verifies job and project sources and supports technical, HR, behavioral, and mixed sets. |
| 84, 87–88 | The [versioned rubric](../apps/api/src/analysis/mock-feedback.ts) verifies answer excerpts, identifies missing STAR elements, and builds follow-ups for communication and technical gaps. Technical accuracy is feedback on the submitted written answer. |
| 85–86 | The [private session API](../apps/api/src/analysis/mock-interviews.controller.ts) supports answer, skip, resume, evaluate, retry, and delete. Tests cover ownership, saved progress, and provider failure. |
| 89–90 | Session feedback shows assessed and skipped counts, rubric points, and a short preparation plan. The [browser smoke test](../e2e/interview-practice.spec.mjs) uses synthetic data and the fake provider. Broader career goals and personalized learning roadmaps are outside this change. |

## Changes in PR 31

| IDs | Implementation evidence |
| --- | --- |
| 91–93 | The [private assistant](../apps/web/src/app/career) accepts scoped career questions, previews deliberate selections, and uses saved match gaps, reviewed skills, or interview topics to prioritize advice. This release handles one question at a time. |
| 94–96, 100 | The [roadmap engine and catalog](../apps/api/src/career/roadmap.ts) validate evidence and resource IDs, suggest role-transition and growth tasks, and link selected learning resources and certifications. Catalog coverage is limited to curated topics. |
| 97 | Salary insight coverage remains unavailable. Activation depends on a verified, permitted dataset with role, location, experience band, currency, publication date, and attribution. |
| 98–99 | The [goal API](../apps/api/src/career/career.controller.ts) saves private goals and candidate-reviewed plans with version checks, weekly study budgets, progress, and preservation of completed milestones during regeneration. [API tests](../apps/api/test/career.test.mjs) cover access, preview selection, provider failure, invalid catalog references, and regeneration. The [browser smoke test](../e2e/career-assistant.spec.mjs) uses the fake provider. |


## Changes in PR 32

| IDs | Implementation evidence |
| --- | --- |
| 114–116, 119–121 | URI versioning preserves the same NestJS handler, DTO validation, session and Origin checks, placement roles, and exception filter on both paths. |
| 117–118 | JWTs and refresh-token rotation remain open. Existing browser callers use revocable database-backed opaque sessions and have no concrete bearer-token requirement. |
| 122, 128 | [Generated OpenAPI](../apps/api/src/openapi/openapi.ts) inventories public and protected v1 operations, with request contracts for sessions, uploads, and queued analysis. |
| 123 | [PostgreSQL limits](../apps/api/src/accounts/attempt-limit.ts) enforce shared write budgets. Tests cover two API instances and fail-closed behavior. Trusted ingress CIDRs and hop count require deployment verification. |
| 124–125, 129–130 | The [durable analysis queue](../apps/api/src/analysis/analysis-jobs.ts) uses an indexed claim, bounded retries, recovered leases, idempotent submission, and a version fence. The new migration covers queue and rate indexes. Hosted worker deployment and queue behavior under production load remain unverified. Other AI requests keep their synchronous handlers. |
| 126–127 | The existing bounded PDF/DOCX upload and scanner path stays in place. The queue stores operational metadata and loads text from its owned resume. Hosted scanning, encryption, and storage verification remain deployment dependencies. |


## Changes in PR 33

| IDs | Implementation evidence |
| --- | --- |
| 131–134, 142–143 | The [prompt registry](../apps/api/src/analysis/prompt-registry.ts) defines task versions and per-task Gemini model settings. Resume results retain configured model and prompt provenance. Background extraction reuses the structured evidence validator. Other task adapters still define their existing prompt text locally. |
| 135–138 | Embeddings, vector search and retrieval remain scheduled for PR 34. |
| 139–141 | [Tracked extraction](../apps/api/src/analysis/tracked-extraction.ts) records calls separately from jobs, permits one consented same-provider fallback for transient failures, and reuses validated results only for matching owner-scoped input and configuration. Old results remain readable and deletion cascades through usage rows. |
| 144–147 | The [synthetic evaluation](../apps/api/src/analysis/evaluation/run.ts) runs with the fake provider in CI. Worker metrics cover latency and count rejected unsupported evidence without sending text. The usage report separates reuse, retries, and known cost subtotals. Billing reconciliation, deployment rate configuration, live quality results, and accounting for other synchronous AI tasks remain open. |

## Changes in PR 34

| IDs | Implementation evidence |
| --- | --- |
| 48 | Compare offers a separate semantic relevance check using relevant reviewed skill names. The deterministic Job Match Score retains its existing policy. |
| 135–136 | The [optional pgvector schema](../apps/api/prisma/vector-index.sql) supports source revisions, model versions, retries, and deletion. Local verification used pgvector 0.8.2. Hosted setup and live embeddings remain deployment checks. |
| 137 | Hybrid search preserves existing filters and campus visibility, with keyword fallback. The [fixture evaluation](../apps/api/test/semantic-search.test.mjs) found 1 relevant top-five result with keywords and 3 with hybrid search. |
| 138 | Career role exploration retrieves eligible listing excerpts, validates suggestion references, checks visibility again before returning citations, and handles sparse retrieval. |

### PR 35 evidence for admin operations

The original baseline counts remain as recorded above.

| ID | Current evidence |
| --- | --- |
| 166 | Implemented. Private Admin page and NestJS platform-admin guard. Candidate and coordinator denial covered by API tests. |
| 167 | Implemented. Paginated account directory, audited status changes, session revocation, suspended login denial, and last-admin guard. |
| 168 | Pending PR 36. Subscription administration needs billing and entitlement models. |
| 169 | Implemented for the retained resume analysis queue. Submission outcomes, reuse, and current queue depth. |
| 170 | Implemented for instrumented background resume analysis. Attempts, latency, token counts, estimated cost, and unknown counts. Other AI tasks lack attempt telemetry. |
| 171 | Implemented. Shared hourly API response counts, 4xx and 5xx counts, and 5xx rate. Production volume and retention require deployment verification. |
| 172 | Implemented for resume analysis. Failure list shows job IDs, safe categories, timestamps, and attempts. |
| 173 | Implemented as aggregate activity counts for retained accounts, resumes, reports, and applications. |
| 174 | Partial. API and database health with check timestamps. Independent worker and provider probes are pending. |
| 175 | Implemented for recorded synthetic evaluations by model and prompt version. Live provider and production evaluation scheduling remain unverified. |
| 176 | Implemented. Candidate submission, private review queue and audited status changes, with account-deletion cleanup. |
| 177 | Implemented as a read-only registry view and a reviewed code/deployment workflow for prompt changes. |
| 178 | Implemented for the feedback-intake flag. Allowlisted writes record before/after state, actor, and timestamp. |

Reproduce with the API admin regression, the Admin Playwright smoke test, and
the evaluation recording command documented in the README.

## Changes in PR 36

Original baseline counts remain intact.

| ID | Current evidence |
| --- | --- |
| 168 | Implemented restricted Admin subscription visibility, reconciliation errors, and audited retry. |
| 179 | Implemented Free-by-default entitlements and Settings allowance. |
| 180 | Implemented Premium entitlements gated on verified paid coverage. |
| 181 | Implemented server-controlled monthly/yearly offer configuration and provider price validation. |
| 182 | Implemented hosted checkout, signed webhook receipt, worker reconciliation, and duplicate checkout protection. Hosted sandbox dependencies remain. |
| 183 | Razorpay adapter covered by synthetic payloads. Test keys, plans, and provider webhook delivery remain unverified. |
| 184 | Stripe adapter covered by synthetic payloads. Test keys, prices, and provider webhook delivery remain unverified. |
| 185 | Implemented renewal projection from verified paid coverage. Verified in fixtures. |
| 186 | Implemented owner-only payment history from reconciled provider invoices. |
| 187 | Partial. Provider-issued invoice links appear when available. ResumePilot does not generate invoices. |
| 188 | Implemented atomic monthly AI usage with queued-job replay and worker retry accounting. |
| 189 | Implemented cancellation, retaining access through the paid-through date. Verified in fixtures. |
| 190 | Implemented failed-renewal state and paid-through expiry. Verified with synthetic events. |

## Changes in PR 37

Release candidate `eeac32f` (PR 36 merged) plus this PR's release fixes.
Previous build `87b6db2`. Results below distinguish local macOS/Chromium and
disposable PostgreSQL 16 evidence from hosted verification. The original
baseline counts remain intact.

| ID | Result | Evidence |
| --- | --- | --- |
| 191 | Pass | Local unit suite via `pnpm test`. |
| 192 | Pass | Local PostgreSQL integration suite, including fresh and prior-schema upgrades. |
| 193 | Pass | Local API suite, including account isolation, billing reconciliation, and rate limiting. |
| 194 | Pass | Eight local web component tests via `pnpm test`. |
| 195 | Pass | 27 browser specs with synthetic accounts and fake providers. |
| 196 | Pass | Session, Origin, recovery, and account isolation regressions. |
| 197 | Pass | PDF and DOCX fixture ingestion, size limits, scanner failure, and private preview. |
| 198 | Pass | Synthetic fake-provider evaluation and controlled Gemini response tests. Live evaluation pending. |
| 199 | Pass | Fixture accuracy checks for PDF/DOCX, including document ordering. No representative production corpus verified. |
| 200 | Pass | Deterministic match and ATS Readiness fixtures. |
| 201 | Pass | Steady [load drill](release-candidate-pr37.md#local-load-and-recovery). |
| 202 | Pass | Bounded stress, rate-limit burst, and recovery in the [load drill](release-candidate-pr37.md#local-load-and-recovery). |
| 203 | Pass | Targeted private cache, cross-account, Origin, and redaction regressions. Hosted security assessment remains unverified. |
| 204 | Pass | Repeatable API and browser regressions, plus disabled-provider claim coverage. |
| 205 | Pass | Local API image build from the repository Dockerfile. |
| 206 | Pass | Compose configuration validated and PostgreSQL/pgvector exercised locally. |
| 207 | Blocked | CI passed. Deployment delivery, rollback, and availability still require staging. |
| 208 | Pass | [PR 36 GitHub Actions verification](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/50440882524). PR 37 runs the same workflow. |
| 209 | Blocked | Local production builds passed. Staging and production access and deployed SHAs unavailable. |
| 210 | Blocked | No authorized hosted deployment access. |
| 211 | Blocked | No managed database access. Local PostgreSQL was verified. |
| 212 | Blocked | No Redis deployment configured. The shared PostgreSQL limiter passed locally. |
| 213 | Blocked | No object storage integration is configured. Synthetic uploads exercised the existing local parser lifecycle. |
| 214 | Blocked | Local Next proxy passed. Hosted ingress topology requires access. |
| 215 | Blocked | No authorized staging host or certificate path available. |
| 216 | Blocked | Local process logs excluded synthetic secrets and content. Hosted collection and routing unverified. |
| 217 | Blocked | Error-monitor payload tests passed with mocked transport. Hosted alert delivery unverified. |
| 218 | Blocked | Local response counters and p95 measured. Staging observability and alert thresholds unverified. |
| 219 | Blocked | [Local dump restored](release-candidate-pr37.md#local-backup-restore-and-rollback). No automated managed snapshot or retention evidence. |
| 220 | Pass | [Local restore and previous-build rehearsal](release-candidate-pr37.md#local-backup-restore-and-rollback). Hosted recovery remains pending. |
| 221 | Blocked | Local shared-limiter test across two API instances passed. Hosted replica count and routing unverified. |
| 222 | Pass | Local liveness and readiness, including a DB outage test and restored-data smoke. |
| 223 | Fail | Single-instance local rollback exposed downtime. Hosted zero-downtime claims remain unverified. |

See [release evidence](release-candidate-pr37.md) for measurements, blockers,
and environment details. The [runbook](release-operations.md) contains
the load, backup, restore, smoke, and rollback commands.

## Changes in PR 38

Original baseline counts remain intact.

| ID | Current evidence |
| --- | --- |
| 224 | Partial. A durable typed workflow orchestrates existing task-specific services after candidate approval. Independent autonomous agents or agent-to-agent delegation are absent. |
| 225 | Implemented in the existing resume analyzer and queue. Preparation links missing profiles to analysis and review, then picks up the reviewed revision. |
| 226 | Implemented in the existing Jobs analyzer and review form. Preparation reuses saved job requirements; job analysis remains a linked review workflow. |
| 227 | Implemented. Tailoring verifies references, and approved suggestions publish an immutable builder snapshot. |
| 228 | Implemented. The Career Assistant produces a time-bounded plan from reviewed job requirements and the match gaps. |
| 229 | Implemented. Interview questions ground prompts in the selected job and up to two reviewed projects from the selected version. |
| 230 | Implemented. Persisted plan, step states, lease recovery, cancellation fencing, and per-step retries. |
| 231 | Implemented. Candidate approval controls AI dispatch and version publishing. Source changes require fresh review. |
| 232 | Implemented. Match evidence and targeted career tasks reuse verified job and resume context. |
| 233 | Implemented in this workflow for reviewed resume evidence, tailored versions, and subsequent interview practice. |
| 234 | Partial. Learning plans use selected-job gaps. Hosted salary and labor-market sources are outside this workflow. |
| 235 | Implemented for deterministic workflow fixtures in the API suite and the dedicated evaluation command. Live model quality remains unverified. |
