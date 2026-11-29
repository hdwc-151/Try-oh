export type FriendHistory = Record<string, number>
export function historyKey(owner: string, viewer: string) { return owner + ':' + viewer }

export function acceptHistory(history: FriendHistory, from: string, to: string, fromOptIn: unknown, toOptIn: unknown, accepted = Date.now()) {
  const previous = accepted - 15 * 24 * 60 * 60 * 1000
  history[historyKey(from, to)] = fromOptIn === true ? previous : accepted
  history[historyKey(to, from)] = toOptIn === true ? previous : accepted
}

export function withinHistory(history: FriendHistory, owner: string, viewer: string, created: number) {
  const since = history[historyKey(owner, viewer)]
  return since === undefined || created >= since
}
