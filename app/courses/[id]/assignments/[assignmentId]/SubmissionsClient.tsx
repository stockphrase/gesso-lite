'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import FilePicker from '@/app/_components/FilePicker'
import { createClient } from '@/lib/supabase/client'

type Stage = { name: string; due_date: string | null }

type Submission = {
  id: number
  user_id: string
  stage_name: string
  filename: string
  submitted_at: string
  returned_filename: string | null
  returned_at: string | null
}

type RosterMember = {
  user_id: string
  name: string | null
  email: string
}

const ALLOWED_EXTENSIONS = ['.doc', '.docx', '.odt']
const MAX_BYTES = 10 * 1024 * 1024

function formatDateShort(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatDateFull(iso: string): string {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function isPastDueDate(due_date: string | null): boolean {
  if (!due_date) return false
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return new Date(due_date + 'T00:00:00') < today
}

function validateFile(f: File): string | null {
  const lower = f.name.toLowerCase()
  if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return 'File must be .doc, .docx, or .odt.'
  }
  if (f.size > MAX_BYTES) {
    return 'File must be 10 MB or smaller.'
  }
  return null
}

export default function SubmissionsClient({
  courseId,
  assignmentId,
  assignmentTitle,
  acceptsSubmissions,
  stages,
  submissions,
  roster,
  isStaff,
  isInstructor,
  currentUserId,
}: {
  courseId: number
  assignmentId: number
  assignmentTitle: string
  acceptsSubmissions: boolean
  stages: Stage[]
  submissions: Submission[]
  roster: RosterMember[]
  isStaff: boolean
  isInstructor: boolean
  currentUserId: string
}) {
  if (isStaff) {
    return (
      <StaffSubmissionsView
        courseId={courseId}
        assignmentId={assignmentId}
        stages={stages}
        submissions={submissions}
        roster={roster}
        isInstructor={isInstructor}
      />
    )
  }
  return (
    <StudentSubmissionsView
      courseId={courseId}
      assignmentId={assignmentId}
      assignmentTitle={assignmentTitle}
      acceptsSubmissions={acceptsSubmissions}
      stages={stages}
      submissions={submissions}
      currentUserId={currentUserId}
    />
  )
}

// ---------------------------------------------------------------------------
// Student view
// ---------------------------------------------------------------------------

function StudentSubmissionsView({
  courseId,
  assignmentId,
  assignmentTitle,
  acceptsSubmissions,
  stages,
  submissions,
}: {
  courseId: number
  assignmentId: number
  assignmentTitle: string
  acceptsSubmissions: boolean
  stages: Stage[]
  submissions: Submission[]
  currentUserId: string
}) {
  const submissionByStage = new Map(submissions.map((s) => [s.stage_name, s]))

  return (
    <div className="gl-section">
      <h2 className="gl-h2">Your submissions</h2>
      {stages.length === 0 ? (
        <div className="gl-empty">No stages to submit.</div>
      ) : (
        stages.map((stage) => (
          <StudentStageBlock
            key={stage.name}
            courseId={courseId}
            assignmentId={assignmentId}
            assignmentTitle={assignmentTitle}
            acceptsSubmissions={acceptsSubmissions}
            stage={stage}
            existing={submissionByStage.get(stage.name) ?? null}
          />
        ))
      )}
    </div>
  )
}

function StudentStageBlock({
  courseId,
  assignmentId,
  assignmentTitle,
  acceptsSubmissions,
  stage,
  existing,
}: {
  courseId: number
  assignmentId: number
  assignmentTitle: string
  acceptsSubmissions: boolean
  stage: Stage
  existing: Submission | null
}) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [showReplace, setShowReplace] = useState(false)

  const isLate = isPastDueDate(stage.due_date) && !existing

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!file) {
      setError('Choose a file first.')
      return
    }
    const v = validateFile(file)
    if (v) {
      setError(v)
      return
    }
    if (
      !confirm(
        `Submit "${file.name}" to ${assignmentTitle} — ${stage.name}?`
      )
    ) {
      return
    }

    const fd = new FormData()
    fd.set('course_id', String(courseId))
    fd.set('assignment_id', String(assignmentId))
    fd.set('stage_name', stage.name)
    fd.set('file', file)

    startTransition(async () => {
      const res = await fetch('/api/submissions/upload', {
        method: 'POST',
        body: fd,
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data?.error ?? 'Upload failed.')
        return
      }
      setFile(null)
      setShowReplace(false)
      router.refresh()
    })
  }

  return (
    <div
      style={{
        padding: '14px 0',
        borderBottom: '0.5px solid var(--gl-hairline)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginBottom: existing && !showReplace ? 10 : 12,
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <p style={{ margin: 0, fontSize: 16 }}>{stage.name}</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!acceptsSubmissions && (
            <span className="gl-pending-tag">Closed</span>
          )}
          {acceptsSubmissions && isLate && (
            <span className="gl-pending-tag">Late</span>
          )}
          <p
            style={{
              margin: 0,
              fontSize: 13,
              color: 'var(--gl-mute)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {existing && (
              <>
                Submitted {formatDateShort(existing.submitted_at)}
                {stage.due_date && ` · Due ${formatDateFull(stage.due_date)}`}
              </>
            )}
            {!existing && stage.due_date && (
              <>
                {isLate ? 'Was due' : 'Due'} {formatDateFull(stage.due_date)}
              </>
            )}
            {!existing && !stage.due_date && 'No due date'}
          </p>
        </div>
      </div>

      {existing && !showReplace ? (
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              padding: '8px 0',
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: 'var(--gl-mute)',
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              }}
            >
              {existing.filename}
            </p>
            {acceptsSubmissions && (
              <button
                type="button"
                className="gl-btn-ghost"
                onClick={() => setShowReplace(true)}
              >
                Replace file
              </button>
            )}
          </div>

          {existing.returned_filename ? (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '8px 0',
                paddingLeft: 16,
                borderLeft: '2px solid var(--gl-accent)',
                marginTop: 4,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 0,
                }}
              >
                <span className="gl-pending-tag" style={{ flexShrink: 0 }}>
                  Returned
                </span>
                <p
                  style={{
                    margin: 0,
                    fontSize: 13,
                    color: 'var(--gl-mute)',
                    fontFamily:
                      'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {existing.returned_filename}
                </p>
              </div>
              <a
                href={`/api/submissions/return/download/${existing.id}`}
                className="gl-btn-ghost"
                style={{ textDecoration: 'none', flexShrink: 0 }}
              >
                Download
              </a>
            </div>
          ) : (
            <p
              style={{
                fontSize: 12,
                color: 'var(--gl-mute)',
                margin: '8px 0 0',
                paddingLeft: 16,
              }}
            >
              Awaiting response from instructor.
            </p>
          )}
        </>
      ) : !acceptsSubmissions ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--gl-mute)' }}>
          This assignment is closed, so uploads are unavailable.
        </p>
      ) : (
        <form onSubmit={handleSubmit}>
          <div
            style={{
              display: 'flex',
              gap: 12,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <FilePicker
              accept=".doc,.docx,.odt"
              onChange={(f) => setFile(f)}
              selected={file}
              disabled={pending}
            />
            <button
              type="submit"
              disabled={pending || !file}
              className="gl-btn"
              style={{ width: 'auto', padding: '8px 14px', flexShrink: 0 }}
            >
              {pending ? 'Uploading…' : 'Upload'}
            </button>
            {existing && showReplace && (
              <button
                type="button"
                className="gl-btn-ghost"
                onClick={() => {
                  setShowReplace(false)
                  setFile(null)
                  setError(null)
                }}
              >
                Cancel
              </button>
            )}
          </div>
          <p
            style={{
              margin: '8px 0 0',
              fontSize: 12,
              color: 'var(--gl-mute)',
            }}
          >
            .doc, .docx, or .odt — max 10 MB.
          </p>
          {error && (
            <div
              className="gl-error"
              style={{ marginTop: 10, fontSize: 13 }}
              role="alert"
            >
              {error}
            </div>
          )}
        </form>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Staff view (with bulk download / upload)
// ---------------------------------------------------------------------------

function StaffSubmissionsView({
  courseId,
  assignmentId,
  stages,
  submissions,
  roster,
  isInstructor,
}: {
  courseId: number
  assignmentId: number
  stages: Stage[]
  submissions: Submission[]
  roster: RosterMember[]
  isInstructor: boolean
}) {
  return (
    <div className="gl-section">
      <h2 className="gl-h2">Submissions</h2>
      {stages.length === 0 ? (
        <div className="gl-empty">No stages defined.</div>
      ) : (
        stages.map((stage) => (
          <StaffStageBlock
            key={stage.name}
            courseId={courseId}
            assignmentId={assignmentId}
            stage={stage}
            submissions={submissions.filter((s) => s.stage_name === stage.name)}
            roster={roster}
            isInstructor={isInstructor}
          />
        ))
      )}
    </div>
  )
}

type SkipEntry = {
  filename: string
  reason:
    | 'no-code-suffix'
    | 'unknown-code'
    | 'not-in-course'
    | 'no-submission'
    | 'wrong-extension'
    | 'too-large'
    | 'empty'
    | 'upload-failed'
    | 'db-update-failed'
  detail?: string
}

function StaffStageBlock({
  courseId,
  assignmentId,
  stage,
  submissions,
  roster,
  isInstructor,
}: {
  courseId: number
  assignmentId: number
  stage: Stage
  submissions: Submission[]
  roster: RosterMember[]
  isInstructor: boolean
}) {
  const router = useRouter()
  const submittedIds = new Set(submissions.map((s) => s.user_id))
  const missing = roster.filter((r) => !submittedIds.has(r.user_id))

  const total = roster.length
  const submittedCount = submissions.length
  const allSubmitted = total > 0 && submittedCount === total
  const stageLate = isPastDueDate(stage.due_date)

  const [copyBanner, setCopyBanner] = useState<string | null>(null)
  const [copyError, setCopyError] = useState<string | null>(null)

  const [showBulkUpload, setShowBulkUpload] = useState(false)
  const [bulkFile, setBulkFile] = useState<File | null>(null)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [bulkResult, setBulkResult] = useState<
    { returned: number; skipped: SkipEntry[] } | null
  >(null)
  const [pending, startTransition] = useTransition()

  async function copyMissing() {
    setCopyError(null)
    const list = missing.map((m) => m.email).join(', ')
    try {
      await navigator.clipboard.writeText(list)
      setCopyBanner(list)
    } catch {
      setCopyBanner(list)
      setCopyError(
        'Could not copy automatically. Select the list and copy manually.'
      )
    }
  }

  const [bulkPhase, setBulkPhase] = useState<'uploading' | 'distributing'>('uploading')

  function handleBulkUpload(e: React.FormEvent) {
    e.preventDefault()
    setBulkError(null)
    setBulkResult(null)
    if (!bulkFile) {
      setBulkError('Choose a zip first.')
      return
    }
    if (!bulkFile.name.toLowerCase().endsWith('.zip')) {
      setBulkError('File must be a .zip.')
      return
    }

    startTransition(async () => {
      // Upload straight to Storage (Vercel caps request bodies at 4.5 MB),
      // then tell the route where to find the zip.
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        setBulkError('Not signed in.')
        return
      }
      setBulkPhase('uploading')
      const stagedName = `${Date.now()}.zip`
      const zipPath = `${courseId}/${user.id}/${stagedName}`
      const { error: stageError } = await supabase.storage
        .from('zip-staging')
        .upload(zipPath, bulkFile, { contentType: 'application/zip' })
      if (stageError) {
        setBulkError(`Upload failed: ${stageError.message}`)
        return
      }

      setBulkPhase('distributing')
      const res = await fetch('/api/returns/zip-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignment_id: assignmentId,
          stage_name: stage.name,
          zip_path: zipPath,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setBulkError(data?.error ?? 'Upload failed.')
        return
      }
      setBulkResult({
        returned: data.returned ?? 0,
        skipped: data.skipped ?? [],
      })
      setBulkFile(null)
      router.refresh()
    })
  }

  const downloadHref = `/api/submissions/zip/${assignmentId}/${encodeURIComponent(stage.name)}`

  return (
    <div style={{ marginBottom: 28 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          paddingBottom: 8,
          borderBottom: '0.5px solid var(--gl-hairline)',
          marginBottom: 8,
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <p style={{ margin: 0, fontSize: 16, fontWeight: 500 }}>{stage.name}</p>
        <div
          style={{
            display: 'flex',
            gap: 14,
            alignItems: 'baseline',
            flexWrap: 'wrap',
          }}
        >
          {allSubmitted ? (
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: 'var(--gl-ink)',
                fontWeight: 500,
              }}
            >
              All {total} submitted ✓
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--gl-mute)' }}>
              {submittedCount} of {total} submitted
              {stage.due_date &&
                ` · ${stageLate ? 'was ' : ''}due ${formatDateShort(stage.due_date + 'T00:00:00')}`}
            </p>
          )}
          {missing.length > 0 && (
            <button
              type="button"
              className="gl-btn-ghost"
              onClick={copyMissing}
            >
              Copy missing emails
            </button>
          )}
          {submittedCount > 0 && (
            <a
              href={downloadHref}
              className="gl-btn-ghost"
              style={{ textDecoration: 'none' }}
            >
              Download all
            </a>
          )}
          {isInstructor && submittedCount > 0 && (
            <button
              type="button"
              className="gl-btn-ghost"
              onClick={() => {
                setShowBulkUpload((v) => !v)
                setBulkResult(null)
                setBulkError(null)
              }}
            >
              {showBulkUpload ? 'Cancel upload' : 'Upload returns zip'}
            </button>
          )}
        </div>
      </div>

      {copyBanner !== null && (
        <div className="gl-banner" style={{ marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <p className="gl-banner-title">
              {copyError ? 'Select to copy' : 'Copied to clipboard.'}
            </p>
            <p
              className="gl-banner-body"
              style={{
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                wordBreak: 'break-all',
                userSelect: 'all',
              }}
            >
              {copyBanner}
            </p>
            {copyError && (
              <p className="gl-banner-body" style={{ fontSize: 12 }}>
                {copyError}
              </p>
            )}
          </div>
          <button
            className="gl-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => {
              setCopyBanner(null)
              setCopyError(null)
            }}
          >
            ×
          </button>
        </div>
      )}

      {showBulkUpload && (
        <div
          style={{
            padding: 14,
            border: '1px solid var(--gl-hairline)',
            marginBottom: 12,
          }}
        >
          <p className="gl-label" style={{ marginBottom: 8 }}>
            Upload returns zip
          </p>
          <p
            style={{
              margin: '0 0 12px',
              fontSize: 12,
              color: 'var(--gl-mute)',
              lineHeight: 1.5,
            }}
          >
            Mark up the files from "Download all" and re-zip them. Each file's
            name must end with the student code (e.g.{' '}
            <span
              style={{
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              }}
            >
              ..._k7m3p.docx
            </span>
            ). Files without a recognizable code are skipped.
          </p>
          <form onSubmit={handleBulkUpload}>
            <div
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <FilePicker
                accept=".zip"
                onChange={(f) => setBulkFile(f)}
                selected={bulkFile}
                disabled={pending}
              />
              <button
                type="submit"
                disabled={pending || !bulkFile}
                className="gl-btn"
                style={{ width: 'auto', padding: '8px 14px', flexShrink: 0 }}
              >
                {pending
                  ? bulkPhase === 'uploading'
                    ? 'Uploading…'
                    : 'Distributing…'
                  : 'Distribute returns'}
              </button>
            </div>
            {bulkError && (
              <div
                className="gl-error"
                style={{ marginTop: 10, fontSize: 13 }}
                role="alert"
              >
                {bulkError}
              </div>
            )}
          </form>
        </div>
      )}

      {bulkResult && (
        <div className="gl-banner" style={{ marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <p className="gl-banner-title">
              Returned to {bulkResult.returned}{' '}
              {bulkResult.returned === 1 ? 'student' : 'students'}.
            </p>
            {bulkResult.skipped.length > 0 && (
              <p className="gl-banner-body" style={{ fontSize: 12 }}>
                Skipped {bulkResult.skipped.length}:{' '}
                {bulkResult.skipped.slice(0, 5).map((s, i) => (
                  <span key={i}>
                    {i > 0 && ', '}
                    <span
                      style={{
                        fontFamily:
                          'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      }}
                    >
                      {s.filename}
                    </span>{' '}
                    ({reasonLabel(s.reason)})
                  </span>
                ))}
                {bulkResult.skipped.length > 5 &&
                  ` and ${bulkResult.skipped.length - 5} more.`}
              </p>
            )}
          </div>
          <button
            className="gl-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => setBulkResult(null)}
          >
            ×
          </button>
        </div>
      )}

      {roster.length === 0 ? (
        <p
          style={{
            fontSize: 13,
            color: 'var(--gl-mute)',
            margin: '8px 0 0',
            textAlign: 'center',
            padding: 16,
          }}
        >
          No students enrolled.
        </p>
      ) : (
        roster.map((r) => {
          const sub = submissions.find((s) => s.user_id === r.user_id)
          return (
            <StaffStudentRow
              key={r.user_id}
              member={r}
              submission={sub ?? null}
              stageDueDate={stage.due_date}
              isInstructor={isInstructor}
            />
          )
        })
      )}
    </div>
  )
}

function reasonLabel(r: SkipEntry['reason']): string {
  switch (r) {
    case 'no-code-suffix':
      return 'no code in filename'
    case 'unknown-code':
      return 'code not recognized'
    case 'not-in-course':
      return 'not in course'
    case 'no-submission':
      return 'student has no submission'
    case 'wrong-extension':
      return 'wrong file type'
    case 'too-large':
      return 'too large'
    case 'empty':
      return 'empty file'
    case 'upload-failed':
      return 'upload failed'
    case 'db-update-failed':
      return 'database error'
  }
}

function StaffStudentRow({
  member,
  submission,
  stageDueDate,
  isInstructor,
}: {
  member: RosterMember
  submission: Submission | null
  stageDueDate: string | null
  isInstructor: boolean
}) {
  const [showUpload, setShowUpload] = useState(false)
  const [returnFile, setReturnFile] = useState<File | null>(null)
  const [returnError, setReturnError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  if (!submission) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '8px 0',
          borderBottom: '0.5px solid var(--gl-hairline)',
        }}
      >
        <div>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--gl-mute)' }}>
            {member.name ?? member.email}
          </p>
          <p
            style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--gl-mute)' }}
          >
            Not submitted
          </p>
        </div>
      </div>
    )
  }

  const submittedDate = new Date(submission.submitted_at)
  const isLate =
    stageDueDate && submittedDate > new Date(stageDueDate + 'T23:59:59')

  function handleReturnUpload(e: React.FormEvent) {
    e.preventDefault()
    setReturnError(null)
    if (!returnFile) {
      setReturnError('Choose a file first.')
      return
    }
    const v = validateFile(returnFile)
    if (v) {
      setReturnError(v)
      return
    }

    const fd = new FormData()
    fd.set('submission_id', String(submission!.id))
    fd.set('file', returnFile)

    startTransition(async () => {
      const res = await fetch('/api/submissions/return', {
        method: 'POST',
        body: fd,
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setReturnError(data?.error ?? 'Upload failed.')
        return
      }
      setReturnFile(null)
      setShowUpload(false)
      router.refresh()
    })
  }

  return (
    <div
      style={{
        padding: '8px 0',
        borderBottom: '0.5px solid var(--gl-hairline)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <p style={{ margin: 0, fontSize: 14 }}>
            {member.name ?? member.email}
          </p>
          <p
            style={{
              margin: '2px 0 0',
              fontSize: 12,
              color: 'var(--gl-mute)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            {isLate && (
              <span
                className="gl-pending-tag"
                style={{ fontSize: 9, padding: '1px 6px' }}
              >
                Late
              </span>
            )}
            <span
              style={{
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              }}
            >
              {submission.filename}
            </span>
            <span> · {formatDateShort(submission.submitted_at)}</span>
          </p>
        </div>
        <a
          href={`/api/submissions/download/${submission.id}`}
          className="gl-btn-ghost"
          style={{ textDecoration: 'none' }}
        >
          Download
        </a>
      </div>

      {isInstructor && (
        <div style={{ marginTop: 8 }}>
          {submission.returned_filename ? (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                paddingLeft: 16,
                borderLeft: '2px solid var(--gl-accent)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 0,
                }}
              >
                <span className="gl-pending-tag" style={{ flexShrink: 0 }}>
                  Returned
                </span>
                <p
                  style={{
                    margin: 0,
                    fontSize: 12,
                    color: 'var(--gl-mute)',
                    fontFamily:
                      'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {submission.returned_filename}
                </p>
              </div>
              <button
                type="button"
                className="gl-btn-ghost"
                onClick={() => setShowUpload((v) => !v)}
                style={{ flexShrink: 0 }}
              >
                {showUpload ? 'Cancel' : 'Replace return'}
              </button>
            </div>
          ) : (
            <div style={{ paddingLeft: 16 }}>
              {!showUpload && (
                <button
                  type="button"
                  className="gl-add-stage-btn"
                  onClick={() => setShowUpload(true)}
                  style={{ marginTop: 0 }}
                >
                  + Upload return
                </button>
              )}
            </div>
          )}

          {showUpload && (
            <form
              onSubmit={handleReturnUpload}
              style={{ marginTop: 10, paddingLeft: 16 }}
            >
              <div
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <FilePicker
                  accept=".doc,.docx,.odt"
                  onChange={(f) => setReturnFile(f)}
                  selected={returnFile}
                  disabled={pending}
                />
                <button
                  type="submit"
                  disabled={pending || !returnFile}
                  className="gl-btn"
                  style={{
                    width: 'auto',
                    padding: '6px 12px',
                    fontSize: 10,
                    flexShrink: 0,
                  }}
                >
                  {pending ? 'Uploading…' : 'Upload return'}
                </button>
              </div>
              {returnError && (
                <div
                  className="gl-error"
                  style={{ marginTop: 8, fontSize: 12 }}
                  role="alert"
                >
                  {returnError}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {!isInstructor && submission.returned_filename && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginTop: 8,
            paddingLeft: 16,
            borderLeft: '2px solid var(--gl-accent)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minWidth: 0,
            }}
          >
            <span className="gl-pending-tag" style={{ flexShrink: 0 }}>
              Returned
            </span>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                color: 'var(--gl-mute)',
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {submission.returned_filename}
            </p>
          </div>
          <a
            href={`/api/submissions/return/download/${submission.id}`}
            className="gl-btn-ghost"
            style={{ textDecoration: 'none', flexShrink: 0 }}
          >
            Download
          </a>
        </div>
      )}
    </div>
  )
}
