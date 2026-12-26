// Shared by the host's local file preview and the authenticated room service.
export type Discussion = {
  title: string;
  hostName: string;
  guestName: string;
  questions: string[];
};

function singleLine(value: unknown, max: number) {
  if (
    typeof value !== "string" ||
    /[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value)
  )
    return null;
  const text = value.trim();
  return text && text.length <= max ? text : null;
}

export function parseDiscussion(value: unknown): Discussion | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const title = singleLine(data.title, 80);
  const hostName = singleLine(data.hostName, 32);
  const guestName = singleLine(data.guestName, 32);
  if (
    !title ||
    !hostName ||
    !guestName ||
    !Array.isArray(data.questions) ||
    data.questions.length !== 7
  )
    return null;
  const questions: string[] = [];
  for (const item of data.questions) {
    const question = singleLine(item, 300);
    if (!question) return null;
    questions.push(question);
  }
  return { title, hostName, guestName, questions };
}
