'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { updateAssignment, deleteAssignment } from './actions'

type Stage = { name: string; due_date: string | null }

type StageDraft = {
  id: string
  name: string
  dueDate: string
  oldName: string
}

function freshStage(): StageDraft {
  return {
    id: `stage-${Math.random().toString(36).slice(2)}`,
    name: '',
    dueDate: '',
    oldName: '',
  }
}

export default function EditAssignmentClient({
  courseId,
  assignmentId,
  courseTitle,
  initialTitle,
  initialDescription,
  initialStages,
  initialClosed,
  initialCutoffDate,
}: {
  courseId: number
  assignmentId: number
  courseTitle: string
  initialTitle: string
  initialDescription: string
  initialStages: Stage[]
  initialClosed: boolean
  initialCutoffDate: string
}) {
  const [title, setTitle] = useState(initialTitle)
  const [description, setDescription] = useState(initialDescription)
  const [closed, setClosed] = useState(initialClosed)
  const [cutoffDate, setCutoffDate] = useState(initialCutoffDate)
  const [stages, setStages] = useState<StageDraft[]>(
    initialStages.length > 0
      ? initialStages.map((s) => ({
          id: `stage-${Math.random().toString(36).slice(2)}`,
          name: s.name,
          dueDate: s.due_date ?? '',
          oldName: s.name,
        }))
      : [freshStage()]
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function updateStage(id: string, patch: Partial<StageDraft>) {
    setStages((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    )
  }

  function addStage() {
    setStages((prev) => [...prev, freshStage()])
  }

  function removeStage(id: string) {
    setStages((prev) =>
      prev.length > 1 ? prev.filter((s) => s.id !== id) : prev
    )
  }

  function moveStage(id: string, direction: -1 | 1) {
    setStages((prev) => {
      const idx = prev.findIndex((s) => s.id === id)
      if (idx < 0) return prev
      const target = idx + direction
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [removed] = next.splice(idx, 1)
      next.splice(target, 0, removed)
      return next
    })
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)

    const formData = new FormData()
    formData.set('title', title)
    formData.set('description', description)
    formData.set('closed', String(closed))
    formData.set('cutoff_date', cutoffDate)
    for (const s of stages) {
      formData.append('stage_name', s.name)
      formData.append('stage_due_date', s.dueDate)
      formData.append('stage_old_name', s.oldName)
    }

    startTransition(async () => {
      const result = await updateAssignment(courseId, assignmentId, formData)
      if (result?.error) setError(result.error)
    })
  }

  function handleDelete() {
    setError(null)

    startTransition(async () => {
      // First call: no cascade opt-in. Server may return counts if submissions exist.
      const probe = await deleteAssignment(courseId, assignmentId)

      if (probe?.error) {
        setError(probe.error)
        return
      }

      if (probe?.requires_cascade) {
        const { submissions, returns } = probe.requires_cascade
        const parts: string[] = []
        parts.push(
          `${submissions} ${submissions === 1 ? 'submission' : 'submissions'}`
        )
        if (returns > 0) {
          parts.push(
            `${returns} ${returns === 1 ? 'marked-up return' : 'marked-up returns'}`
          )
        }
        const msg =
          `Delete "${initialTitle}"?\n\n` +
          `This will also permanently delete ${parts.join(' and ')}. ` +
          `Files will be removed from storage. This cannot be undone.`

        if (!confirm(msg)) return

        const cascadeResult = await deleteAssignment(courseId, assignmentId, {
          cascade: true,
        })
        if (cascadeResult?.error) {
          setError(cascadeResult.error)
        }
        return
      }

      // No submissions — the server already deleted and redirected.
      // We only get here if the server response somehow didn't redirect.
    })
  }

  return (
    <>
      <div className="gl-page-header">
        <div>
          <p className="gl-eyebrow">
            <Link
              href={`/courses/${courseId}/assignments/${assignmentId}`}
              style={{
                color: 'var(--gl-mute)',
                textDecoration: 'none',
                borderBottom: '1px solid var(--gl-hairline)',
                paddingBottom: 1,
              }}
            >
              ← {initialTitle}
            </Link>
          </p>
          <h1 className="gl-h1" style={{ marginTop: 4 }}>
            Edit assignment
          </h1>
          <p
            style={{
              fontSize: 13,
              color: 'var(--gl-mute)',
              margin: '6px 0 0',
            }}
          >
            in {courseTitle}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 20 }}>
          <label htmlFor="title" className="gl-label">
            Title
          </label>
          <input
            id="title"
            className="gl-input"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: 24 }}>
          <label htmlFor="description" className="gl-label">
            Description
          </label>
          <textarea
            id="description"
            className="gl-textarea"
            style={{ minHeight: 70, fontFamily: 'var(--font-sans)' }}
            placeholder="Optional. Shown on the assignment page."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: 24 }}>
          <p className="gl-label" style={{ marginBottom: 8 }}>
            Submissions
          </p>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 14,
              marginBottom: 12,
            }}
          >
            <input
              type="checkbox"
              checked={closed}
              onChange={(e) => setClosed(e.target.checked)}
            />
            Closed — students can no longer submit or replace files
          </label>
          <label htmlFor="cutoff_date" className="gl-label">
            Automatic cutoff date (optional)
          </label>
          <input
            id="cutoff_date"
            type="date"
            className="gl-input"
            style={{ maxWidth: 200 }}
            value={cutoffDate}
            onChange={(e) => setCutoffDate(e.target.value)}
          />
          <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--gl-mute)' }}>
            Submissions close at the end of this day (Eastern time). Leave
            blank to keep the assignment open until you close it. Existing
            submissions stay viewable and returnable.
          </p>
        </div>

        <div style={{ marginBottom: 24 }}>
          <p className="gl-label" style={{ marginBottom: 12 }}>
            Stages
          </p>

          {stages.map((stage, idx) => (
            <div
              key={stage.id}
              style={{
                display: 'flex',
                gap: 12,
                alignItems: 'flex-end',
                padding: '10px 0',
                borderBottom: '0.5px solid var(--gl-hairline)',
              }}
            >
              <div style={{ flex: 1 }}>
                {idx === 0 && (
                  <label
                    style={{
                      fontSize: 10,
                      letterSpacing: '0.16em',
                      textTransform: 'uppercase',
                      color: 'var(--gl-mute)',
                      fontWeight: 500,
                      display: 'block',
                      marginBottom: 4,
                    }}
                  >
                    Name
                  </label>
                )}
                <input
                  type="text"
                  className="gl-stage-input"
                  placeholder="Proposal"
                  value={stage.name}
                  onChange={(e) =>
                    updateStage(stage.id, { name: e.target.value })
                  }
                />
              </div>
              <div style={{ flex: '0 0 180px' }}>
                {idx === 0 && (
                  <label
                    style={{
                      fontSize: 10,
                      letterSpacing: '0.16em',
                      textTransform: 'uppercase',
                      color: 'var(--gl-mute)',
                      fontWeight: 500,
                      display: 'block',
                      marginBottom: 4,
                    }}
                  >
                    Due date
                  </label>
                )}
                <input
                  type="date"
                  className="gl-stage-input"
                  value={stage.dueDate}
                  onChange={(e) =>
                    updateStage(stage.id, { dueDate: e.target.value })
                  }
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: 4,
                  flexShrink: 0,
                  alignItems: 'center',
                }}
              >
                <button
                  type="button"
                  aria-label="Move up"
                  onClick={() => moveStage(stage.id, -1)}
                  disabled={idx === 0}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: idx === 0 ? 'var(--gl-hairline)' : 'var(--gl-mute)',
                    cursor: idx === 0 ? 'not-allowed' : 'pointer',
                    padding: '4px 6px',
                    fontSize: 14,
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  onClick={() => moveStage(stage.id, 1)}
                  disabled={idx === stages.length - 1}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color:
                      idx === stages.length - 1
                        ? 'var(--gl-hairline)'
                        : 'var(--gl-mute)',
                    cursor:
                      idx === stages.length - 1 ? 'not-allowed' : 'pointer',
                    padding: '4px 6px',
                    fontSize: 14,
                  }}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="gl-stage-remove"
                  aria-label="Remove stage"
                  onClick={() => removeStage(stage.id)}
                  disabled={stages.length === 1}
                  style={{
                    opacity: stages.length === 1 ? 0.3 : 1,
                    cursor: stages.length === 1 ? 'not-allowed' : 'pointer',
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            className="gl-add-stage-btn"
            onClick={addStage}
          >
            + Add stage
          </button>
        </div>

        {error && (
          <div className="gl-error" style={{ marginBottom: 20 }} role="alert">
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button
            type="submit"
            disabled={pending}
            className="gl-btn"
            style={{ width: 'auto', padding: '10px 18px' }}
          >
            {pending ? 'Saving…' : 'Save changes'}
          </button>
          <Link
            href={`/courses/${courseId}/assignments/${assignmentId}`}
            className="gl-btn-ghost"
            style={{ textDecoration: 'none' }}
          >
            Cancel
          </Link>
        </div>
      </form>

      <div
        style={{
          marginTop: 48,
          paddingTop: 16,
          borderTop: '0.5px solid var(--gl-hairline)',
        }}
      >
        <p
          style={{
            fontSize: 13,
            color: 'var(--gl-mute)',
            margin: '0 0 10px',
          }}
        >
          Permanently delete this assignment. If submissions exist, they will
          also be permanently deleted (with a confirmation prompt).
        </p>
        <button
          type="button"
          onClick={handleDelete}
          disabled={pending}
          style={{
            background: 'transparent',
            border: '0.5px solid var(--gl-accent)',
            padding: '6px 12px',
            fontSize: 11,
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            color: 'var(--gl-accent)',
            cursor: 'pointer',
            fontWeight: 500,
          }}
        >
          Delete assignment
        </button>
      </div>
    </>
  )
}
