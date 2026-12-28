// Experimental automatic episode capture.
//
// Default is OFF. When config.autoCapture=true, this listens to the committed
// session log (`session/event`), buffers one turn per session, and at turn/end
// writes one compact episode ("User: ...\nAssistant: ...") into the memory store.
// Listener failures are contained: capture must never break a running session.
//
// The event shapes follow the pattern used by existing DSH community plugins
// (session.header.origin, turn/start, user/message, assistant/message, turn/end).
// Live validation against a running DSH profile is still required.

function blocksToText(content) {
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (!block) continue;
    if (typeof block === 'string') parts.push(block);
    else if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
  }
  return parts.join('\n').trim();
}

function collectFromSnapshot(session, turn) {
  try {
    if (!session || typeof session.snapshotEvents !== 'function') return null;
    const events = session.snapshotEvents();
    if (!events || !events.length) return null;
    let start = -1;
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i].type === 'turn/start' && Number(events[i].data?.turn) === Number(turn)) {
        start = i;
        break;
      }
    }
    if (start === -1) return null;
    const users = [];
    const assistants = [];
    for (let i = start + 1; i < events.length; i++) {
      const item = events[i];
      if (item.type === 'turn/end') break;
      if (item.type === 'user/message' && item.data?.source?.kind === 'user') {
        const text = blocksToText(item.data?.content);
        if (text) users.push(text);
      } else if (item.type === 'assistant/message') {
        const text = blocksToText(item.data?.message?.content);
        if (text) assistants.push(text);
      }
    }
    return { users, assistants };
  } catch {
    return null;
  }
}

export function registerCapture(ctx, { store, config = {} } = {}) {
  if (!ctx || typeof ctx.on !== 'function') throw new Error('ctx.on is required for autoCapture');
  if (!store || typeof store.remember !== 'function') throw new Error('store is required for autoCapture');
  const buffers = new Map();
  const scope = config.scope || 'default';
  const maxChars = Number(config.autoCaptureMaxChars) > 0 ? Number(config.autoCaptureMaxChars) : 4000;
  const minChars = Number.isFinite(Number(config.autoCaptureMinChars)) ? Number(config.autoCaptureMinChars) : 12;

  const onEvent = (session, event) => {
    try {
      if (!session || !event || typeof event.type !== 'string') return;
      const origin = session.header?.origin;
      if (origin === 'subagent' || origin === 'side') return;
      if (event.type === 'turn/start') {
        buffers.set(String(session.id), {
          turn: Number(event.data?.turn) || 0,
          users: [],
          assistants: [],
        });
        return;
      }
      if (event.type === 'user/message') {
        if (event.data?.source?.kind !== 'user') return;
        const text = blocksToText(event.data?.content);
        if (!text) return;
        const buffer = buffers.get(String(session.id)) || { turn: 0, users: [], assistants: [] };
        buffer.users.push(text);
        buffers.set(String(session.id), buffer);
        return;
      }
      if (event.type === 'assistant/message') {
        const text = blocksToText(event.data?.message?.content);
        if (!text) return;
        const buffer = buffers.get(String(session.id)) || { turn: 0, users: [], assistants: [] };
        buffer.assistants.push(text);
        buffers.set(String(session.id), buffer);
        return;
      }
      if (event.type !== 'turn/end') return;
      const id = String(session.id);
      const buffer = buffers.get(id);
      buffers.delete(id);
      const reason = event.data?.reason?.kind;
      if (reason === 'forked') return;
      const turn = Number(event.data?.turn) || buffer?.turn || 0;
      const reconstructed = collectFromSnapshot(session, turn);
      const users = reconstructed ? reconstructed.users : (buffer?.users || []);
      const assistants = reconstructed ? reconstructed.assistants : (buffer?.assistants || []);
      const userText = users.join('\n\n').trim();
      const assistantText = assistants.join('\n\n').trim();
      if (!userText || userText.length < minChars) return;
      if (!assistantText && !buffer) return;
      let text = `User: ${userText}\nAssistant: ${assistantText}`;
      if (text.length > maxChars) text = `${text.slice(0, maxChars)}…`;
      const eventTime = Number.isFinite(new Date(event.time).getTime())
        ? new Date(event.time).toISOString() : new Date().toISOString();
      try {
        store.remember({
          type: 'episode',
          text,
          summary: `对话：${userText.slice(0, 150)}`,
          eventTime,
          source: { kind: 'session', ref: `${id}:${turn}` },
          scope,
          salience: 0.5,
          importance: 'normal',
        });
      } catch {
        // Capture must never break the running session (for example, a secret
        // guard rejection or a filesystem error).
      }
    } catch {
      // Swallow listener errors; capture is best-effort and opt-in.
    }
  };

  ctx.on('session/event', onEvent);
  return () => {
    buffers.clear();
  };
}
