/** Một mục trên bảng tin: bài đăng hoặc bình chọn, xếp chung theo thời gian. */
export type FeedEntry<Post, Poll> =
  | { kind: 'post'; id: string; createdAt: number; post: Post }
  | { kind: 'poll'; id: string; createdAt: number; poll: Poll }

/**
 * Trộn bài đăng và bình chọn theo thời gian, mới nhất trước. Bình chọn còn mở mà mình chưa chọn được
 * đẩy lên đầu để không bị lỡ trước khi hết hạn.
 */
export function mergeFeed<Post extends { id: string; createdAt: number }, Poll extends { id: string; createdAt: number }>(
  posts: Post[],
  polls: Poll[],
  pinPoll: (poll: Poll) => boolean = () => false,
): FeedEntry<Post, Poll>[] {
  const entries: FeedEntry<Post, Poll>[] = [
    ...posts.map((post) => ({ kind: 'post' as const, id: post.id, createdAt: post.createdAt, post })),
    ...polls.map((poll) => ({ kind: 'poll' as const, id: poll.id, createdAt: poll.createdAt, poll })),
  ]
  const pinned = (entry: FeedEntry<Post, Poll>) => entry.kind === 'poll' && pinPoll(entry.poll)
  return entries.sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || b.createdAt - a.createdAt)
}

/** Số mục hiện thêm mỗi lần bấm "Xem thêm" (giảm phần phải vẽ khi bảng tin dài). */
export const FEED_PAGE_SIZE = 10
