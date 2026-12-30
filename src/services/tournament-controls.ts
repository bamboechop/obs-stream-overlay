export interface HeldMatch {
  holdId: string;
  year: number;
  round: number;
  matchId: string;
  decision: 'hidden' | 'pending-coin' | 'coin' | 'votes';
}

export interface PresentationReply {
  accepted: boolean;
  held?: HeldMatch;
}

// BroadcastCustomEvent confirms transport only. Return an application receipt
// after handling the input. Nothing from OBS is a publication request.
export function createControlReceiver(
  source: string,
  present?: (command: string) => PresentationReply,
  remind?: () => boolean,
) {
  const seen = new Map<string, number>();
  return (event: Record<string, unknown>, active: boolean, live: boolean) => {
    const { action, requestId, sentAt, command } = event;
    const reminder = action === 'tournament.remind';
    if (reminder
      ? !remind
      : action !== 'tournament.present' || !present || typeof command !== 'string') {
      return;
    }
    // Preserve the original BMB-409 one-shot event.
    if (reminder && requestId === undefined && sentAt === undefined) {
      if (live) {
        remind!();
      }
      return;
    }
    const now = Date.now();
    if (typeof requestId !== 'string' || requestId.length !== 36
      || typeof sentAt !== 'number' || !Number.isSafeInteger(sentAt) || Math.abs(now - sentAt) > 1500) {
      return;
    }
    for (const [id, expiry] of seen) {
      if (expiry < now) {
        seen.delete(id);
      }
    }
    if (seen.has(requestId)) {
      return;
    }
    seen.set(requestId, sentAt + 1500);
    let reply: PresentationReply = { accepted: false };
    if (reminder && live && remind) {
      reply.accepted = remind();
    } else if (!reminder && active && present && typeof command === 'string') {
      reply = present(command);
    }
    return {
      action: 'tournament.receipt',
      source,
      requestId,
      accepted: reply.accepted,
      ...(reply.held
        ? {
            held: { ...reply.held },
          }
        : {}),
    };
  };
}
