// Shared filename rules for everything uploaded to Storage.
//
// Allowlist (not denylist): letters, digits, space, hyphen, underscore,
// period, and parentheses. Anything else can break Storage keys, headers or
// URLs further down the pipeline, so we catch it here with a clear message.

const DISALLOWED = /[^A-Za-z0-9 \-_.()]/g
const MAX_LENGTH = 200

export type FilenameCheck =
  | { ok: true; filename: string }
  | { ok: false; error: string }

function display(ch: string): string {
  // Make invisible/control characters readable in the error message.
  const code = ch.codePointAt(0) ?? 0
  if (code < 0x20 || code === 0x7f) return `[control character]`
  return ch
}

/**
 * Strict check for single-file uploads where the user can simply rename the
 * file and retry. Returns a student-readable error naming the bad characters.
 */
export function checkFilename(name: string): FilenameCheck {
  const bad = Array.from(new Set(name.match(DISALLOWED) ?? []))
  if (bad.length > 0) {
    const list = bad.map((c) => `\`${display(c)}\``).join(' ')
    return {
      ok: false,
      error:
        `Your filename contains ${bad.length === 1 ? 'a character' : 'characters'} ` +
        `that ${bad.length === 1 ? "isn't" : "aren't"} allowed (${list}). ` +
        `Please rename the file using only letters, numbers, spaces, hyphens, ` +
        `underscores, periods, or parentheses, then try again.`,
    }
  }
  const filename = name.replace(/^\.+/, '').slice(0, MAX_LENGTH)
  if (!filename) {
    return { ok: false, error: 'Filename is empty. Please rename the file.' }
  }
  return { ok: true, filename }
}

/**
 * Lenient version for bulk uploads (zip entries, readings) where rejecting a
 * whole batch over one name would be unhelpful: replace bad characters with `_`.
 */
export function sanitizeFilename(name: string): string {
  return name.replace(DISALLOWED, '_').replace(/^\.+/, '').slice(0, MAX_LENGTH)
}
