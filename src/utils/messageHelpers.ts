// [NEMOTRON-REVIEW]
export function isMessageStarredByUser(isStarred: unknown, currentUserId?: string | null): boolean {
  if (Array.isArray(isStarred)) {
    return Boolean(currentUserId && isStarred.some((id: any) => String(id?._id || id) === String(currentUserId)));
  }
  return Boolean(isStarred);
}
