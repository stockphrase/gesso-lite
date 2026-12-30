# Punchlist

Future changes and bug reports that aren't being fixed immediately. Add new items at the top.

---

## Reduce students submitting to the wrong assignment (grey out / hide past-due assignments)

- **Reported:** 2026-10-10
- **Area:** student-facing course/assignment list and submission UI under `app/courses/[id]/`
- **Related:** "Let instructors close an assignment to further submissions" (same due-date/closed state could drive this)

**Problem:** Students find the UI confusing and are submitting work to the wrong assignment.

**Ideas:**
- Once the due date passes (or the assignment is closed), grey out the assignment in the student's list, or collapse it into a "Past assignments" section so the current one is the obvious target.
- Sort the list so the next-due assignment is first and visually emphasized.
- Disable or de-emphasize the upload control on past-due assignments, with a "Past due" label. Decide whether late submissions remain allowed (if so, don't fully hide the control, just make it clearly secondary).
- Add a confirmation step on upload that names the assignment ("Submit to *Essay 2*?"), and show the assignment title prominently on the upload page.
- **Candidate design (submission window):** each assignment has a due date plus a window of N days before and after it (e.g. 2-3 days each side, possibly configurable per assignment). Students can upload only while the current time is inside the window, and ideally only one assignment is open to them at a time. Outside its window an assignment is greyed out/closed. This would subsume the manual "close assignment" item: closing = window ends.
  - Windows of adjacent assignments must not overlap, or the "only one open" guarantee breaks. Validate at assignment creation/edit time, or define the rule as "the assignment whose due date is nearest wins".
  - Need a plan for legitimate late/early cases (extensions, illness): per-student override or instructor upload on a student's behalf.
  - Enforce server-side in the upload route using server time, not just the UI. Mind time zones (store UTC, display and reason about due dates in the course's zone).
  - Readings/other non-assignment uploads shouldn't be affected.
- **Candidate design (progress timeline, pairs with the window):** show students a checklist/timeline of all assignments in due-date order. A green check marks assignments they've submitted, an empty marker for ones not yet done, with the currently open one highlighted. Reassures them past work was received and shows what's ahead.
  - Distinguish states: submitted (check), open now (highlighted, upload available), upcoming (not yet open), missed/past window with no submission (neutral or flagged, not a scary red by default), returned/marked (optional extra badge).
  - Derive "submitted" from existing submission records per student per assignment; no new data needed beyond the window dates.
  - Upcoming assignments could show title and due date but no upload control, so they can't be submitted to by mistake.
  - Consider showing the submitted filename and timestamp as confirmation.
- Ask a few students what specifically misleads them (similar titles? list order? multiple open assignments?) before choosing, since hiding past-due items may not address the cause.

---

## Let instructors close an assignment to further submissions

- **Reported:** 2026-10-10
- **Area:** assignments table/migration, `app/api/submissions/upload/route.ts`, instructor assignment page (`app/courses/[id]/assignments/[assignmentId]/`), student submission UI

**Need:** At some point the instructor needs to be able to close an assignment so students can no longer submit (or resubmit) to it.

**Open questions / ideas:**
- Manual close/reopen toggle by the instructor, and/or an automatic cutoff date (separate from the due date, to allow late submissions for a while).
- Enforce server-side in the submission upload route (and in RLS/storage policies if students can write directly), not just by hiding the UI.
- Student UI should show a clear "Closed" state and explain why the upload is unavailable.
- Decide whether instructors can still upload on a student's behalf after close, and whether existing submissions stay viewable/returnable (presumably yes).

---

## Bulk returns zip upload fails for zips over ~4.5 MB — upload via Supabase Storage instead

- **Reported:** 2026-10-07
- **Area:** `app/api/returns/zip-upload/route.ts`, `app/courses/[id]/assignments/[assignmentId]/SubmissionsClient.tsx` (`handleBulkUpload`), new migration `supabase/migrations/0014_storage_zip_staging.sql`

**Problem:** "Upload returns zip" POSTs the whole zip as multipart form data to `/api/returns/zip-upload`. A 15.1 MB zip of marked-up essays fails:
- **On Vercel:** request bodies to Functions are capped at 4.5 MB on all plans (not configurable). The request is rejected before the route runs, so the page just shows "Upload failed."
- **Locally:** `proxy.ts` matches `/api/*`, so Next.js buffers the body with a default 10 MB cap (`experimental.proxyClientMaxBodySize`). The body is truncated, `request.formData()` throws, and the route returns "Invalid form data."
- The route's own `MAX_ZIP_BYTES` (200 MB) is never reached.

Note: the same 4.5 MB cap would also hit single-file uploads over 4.5 MB (`submissions/upload`, `submissions/return`, `readings/upload`) even though their per-file limit is 10 MB. Out of scope here, but the same pattern could fix them.

**Interim workaround:** split the essays into several zips of ~4 MB or less and upload them one at a time (each upload only touches the files in its zip). For local testing only, set `experimental: { proxyClientMaxBodySize: '50mb' }` in `next.config.ts`.

**Proposed fix (browser uploads directly to Storage; route processes by path):**
1. **New migration `0014_storage_zip_staging.sql`:** create a private `zip-staging` bucket (`file_size_limit` 200 MB, `allowed_mime_types` `application/zip` and `application/x-zip-compressed`). The existing `course-files` bucket can't be reused: it only allows doc/docx/odt/pdf and caps files at 10 MB. Path layout `zip-staging/{courseId}/{userId}/{filename}.zip`, with RLS policies for INSERT, SELECT and DELETE, each requiring `(storage.foldername(name))[2] = auth.uid()::text` and `is_instructor_of_course(foldername[1]::bigint)`, so an instructor can only touch their own staged zips. Check the Supabase project's global upload size limit (Storage settings) is at least the zip size; the free plan caps at 50 MB.
2. **Client (`handleBulkUpload`):** instead of `fetch(..., { body: FormData })`, use the browser Supabase client (`lib/supabase/client.ts`) to `storage.from('zip-staging').upload('{courseId}/{userId}/{timestamp}-{name}.zip', file)`. Get the user id from `supabase.auth.getUser()`. Then POST JSON `{ assignment_id, stage_name, zip_path }` to `/api/returns/zip-upload`. Show an "Uploading…" then "Distributing…" state, and if the standard upload struggles on slow connections, consider Supabase's resumable (TUS) upload.
3. **Route (`zip-upload/route.ts`):** replace `request.formData()` with `request.json()`. Validate `zip_path` has exactly three segments, the second equals `user.id`, and the first equals `assignment.course_id` (after the existing instructor check). Download with `supabase.storage.from('zip-staging').download(zip_path)`, check `size <= MAX_ZIP_BYTES`, and feed it to `JSZip.loadAsync` as today. The rest of the per-file loop is unchanged.
4. **Cleanup:** remove the staged zip with `storage.remove([zip_path])` on every exit after download (success, unreadable zip, too large). If the route fails before that, the zip is orphaned, so consider a scheduled sweep of objects in `zip-staging` older than 24 hours.
5. **Memory/time check:** the route still holds the whole zip in memory via JSZip and does a sequential upload per file. Confirm a 15 MB zip of ~30+ essays finishes within the function duration limit (default 300 s on Fluid Compute) and memory limit.
6. **Docs:** update the "Upload returns zip" help text in `docs/instructor-manual.html` if it mentions size limits.

**Test plan:** (a) 15 MB zip on the deployed site returns to all matched students; (b) bad zip shows "Could not read zip." and leaves no object in `zip-staging`; (c) a second instructor cannot read or delete the first one's staged zip (RLS); (d) a student account cannot upload to `zip-staging`; (e) tampered `zip_path` (another user's id, another course) is rejected with 400.

---

## Tighten uploaded-filename validation and improve the rejection error

- **Reported:** 2026-10-02
- **Area:** `app/api/submissions/upload/route.ts` (and the duplicated `safeFilename()` logic in `app/api/submissions/return/route.ts`, `app/api/readings/upload/route.ts`, `app/api/returns/zip-upload/route.ts`)

**Problem:** A student's upload failed today because their filename contained a `?`. The current `safeFilename()` only strips `/`, `\`, and ASCII control characters — every other special character (`?`, `*`, `:`, `|`, `"`, `<`, `>`, `#`, `%`, `&`, etc.) passes through untouched, so it isn't caught at validation time. It instead breaks later, deeper in the pipeline (Supabase Storage path, headers, etc.), producing a generic/unhelpful error that doesn't tell the student their filename is the problem.

**Proposed fix:**
1. Replace or extend `safeFilename()` (and its three duplicates) with a stricter allowlist of characters for uploaded filenames, rather than a denylist — e.g. allow only alphanumerics, spaces, `-`, `_`, `.`, `(`, `)`, and reject/replace everything else.
2. Apply the same tightened rule consistently across all four routes that currently duplicate this logic (consider extracting a shared helper instead of four copies).
3. When a filename contains a disallowed character, surface a clear, actionable error to the student (e.g. "Your filename contains a character that isn't allowed (`?`). Please rename the file using only letters, numbers, spaces, hyphens, underscores, or periods, then try again.") instead of letting it fail downstream with an opaque error.
