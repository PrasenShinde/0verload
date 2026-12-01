import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowDown, Loader2, MessagesSquare, RotateCcw, SendHorizontal, WifiOff } from 'lucide-react';
import { chatApi } from '@/api/chat';
import { useAuth } from '@/context/AuthContext';
import { CHAT_UNREAD_KEY } from '@/hooks/useNotifications';
import { useRealtimeStatus, useSocketEvent } from '@/hooks/useRealtime';
import { getSocket } from '@/lib/realtime';
import { cn, friendlyDay, getErrorMessage } from '@/lib/utils';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/common/UserAvatar';

const GROUP_GAP_MS = 5 * 60 * 1000;
const newClientId = () =>
  (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Renders a message body with @mentions highlighted (only names the server stored as mentions). */
function MessageBody({ body, mentions = [], meId }) {
  const parts = useMemo(() => {
    const names = mentions.filter((m) => m?.name).sort((a, b) => b.name.length - a.name.length);
    if (!names.length) return [body];
    const rx = new RegExp(`(@(?:${names.map((m) => escapeRx(m.name)).join('|')}))`, 'g');
    return body.split(rx).map((chunk) => {
      const user = chunk.startsWith('@') && names.find((m) => `@${m.name}` === chunk);
      return user ? { user, text: chunk } : chunk;
    });
  }, [body, mentions]);
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <span
            key={i}
            className={cn('rounded px-0.5 font-medium', p.user._id === meId ? 'bg-org text-org-foreground' : 'bg-org/15 text-org-ink')}
          >
            {p.text}
          </span>
        )
      )}
    </p>
  );
}

/** @mention autocomplete: the "@query" right before the caret, or null. */
function mentionQuery(text, caret) {
  const m = /(^|\s)@([^\s@]{0,40})$/.exec(text.slice(0, caret));
  return m ? { query: m[2], start: caret - m[2].length - 1 } : null;
}

function Composer({ projectId, members, meId, onSend }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(() => new Map()); // name → user id
  const [mention, setMention] = useState(null); // { query, start }
  const [active, setActive] = useState(0);
  const ref = useRef(null);
  const lastTyping = useRef(0);

  const candidates = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    return members
      .filter((m) => m._id !== meId)
      .filter((m) => !q || m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || m.name.toLowerCase().startsWith(q))
      .slice(0, 6);
  }, [mention, members, meId]);

  const update = (value, caret) => {
    setText(value);
    const mq = mentionQuery(value, caret);
    setMention(mq);
    setActive(0);
    const now = Date.now();
    if (value && now - lastTyping.current > 3000) {
      lastTyping.current = now;
      getSocket()?.emit('chat:typing', { projectId });
    }
  };

  const choose = (user) => {
    const el = ref.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, mention.start);
    const after = text.slice(caret);
    const insert = `@${user.name} `;
    const next = before + insert + after;
    setText(next);
    setPicked((m) => new Map(m).set(user.name, user._id));
    setMention(null);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = before.length + insert.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    // Only names still present in the text count as mentions.
    const mentions = [...picked.entries()].filter(([name]) => body.includes(`@${name}`)).map(([, id]) => id);
    onSend({ body, mentions });
    setText('');
    setPicked(new Map());
    setMention(null);
  };

  const onKeyDown = (e) => {
    if (mention && candidates.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((a) => (a + 1) % candidates.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((a) => (a - 1 + candidates.length) % candidates.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        choose(candidates[active]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMention(null);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="relative border-t bg-card p-3">
      {mention && candidates.length > 0 && (
        <ul
          role="listbox"
          aria-label="Mention a project member"
          className="absolute bottom-full left-3 right-3 mb-2 max-w-sm overflow-hidden rounded-xl border bg-popover p-1 shadow-lift"
        >
          {candidates.map((m, i) => (
            <li key={m._id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(m);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm', i === active && 'bg-accent')}
              >
                <UserAvatar user={m} size="xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{m.email}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          maxLength={4000}
          onChange={(e) => update(e.target.value, e.target.selectionStart)}
          onKeyDown={onKeyDown}
          onClick={(e) => setMention(mentionQuery(text, e.currentTarget.selectionStart))}
          placeholder="Message the project… Type @ to mention someone"
          aria-label="Message"
          className="scrollbar-thin max-h-40 min-h-[42px] flex-1 resize-none rounded-lg border bg-background px-3 py-2.5 text-sm outline-none [field-sizing:content] focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/15"
        />
        <Button variant="org" size="icon" className="size-[42px]" onClick={submit} disabled={!text.trim()} aria-label="Send message">
          <SendHorizontal />
        </Button>
      </div>
      <p className="mt-1.5 hidden text-[11px] text-muted-foreground sm:block">Enter to send · Shift + Enter for a new line</p>
    </div>
  );
}

/**
 * Group chat for a project. History loads in pages (newest first, older on demand); new messages
 * arrive over the socket, with polling as a fallback while the connection is down.
 */
export function ChatPanel({ project }) {
  const projectId = project._id;
  const { user } = useAuth();
  const qc = useQueryClient();
  const connected = useRealtimeStatus();
  const key = useMemo(() => ['chat', projectId], [projectId]);
  const scrollRef = useRef(null);
  const stickToBottom = useRef(true);
  const prevHeight = useRef(null);
  const [pending, setPending] = useState([]); // optimistic sends: { clientId, body, mentions, status }
  const [typing, setTyping] = useState(null);
  const [showJump, setShowJump] = useState(false);

  const { data: members = [] } = useQuery({ queryKey: ['chat-members', projectId], queryFn: () => chatApi.members(projectId) });

  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => chatApi.messages(projectId, { before: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => (last.hasMore && last.messages.length ? last.messages[0]._id : undefined),
    refetchInterval: connected ? false : 10_000,
  });

  const messages = useMemo(() => {
    const seen = new Set();
    return [...(query.data?.pages || [])]
      .reverse()
      .flatMap((p) => p.messages)
      .filter((m) => (seen.has(m._id) ? false : seen.add(m._id)));
  }, [query.data]);

  const markRead = useCallback(() => {
    chatApi
      .markRead(projectId)
      .then(() => qc.invalidateQueries({ queryKey: CHAT_UNREAD_KEY }))
      .catch(() => {});
  }, [projectId, qc]);

  // Join the project's room now and after every reconnect.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const join = () => socket.emit('chat:join', { projectId }, () => {});
    if (socket.connected) join();
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
      socket.emit('chat:leave', { projectId });
    };
  }, [projectId, connected]);

  // After a reconnect, catch up on anything missed while offline.
  useEffect(() => {
    if (connected) qc.invalidateQueries({ queryKey: key });
  }, [connected, qc, key]);

  useEffect(() => {
    markRead();
  }, [markRead]);

  const onMessage = useCallback(
    ({ projectId: pid, message }) => {
      if (pid !== projectId) return;
      qc.setQueryData(key, (old) => {
        if (!old?.pages?.length) return old;
        if (old.pages.some((p) => p.messages.some((m) => m._id === message._id))) return old;
        const [first, ...rest] = old.pages;
        return { ...old, pages: [{ ...first, messages: [...first.messages, message] }, ...rest] };
      });
      setPending((list) => list.filter((p) => p.clientId !== message.clientId));
      if (message.sender?._id !== user?._id) {
        setTyping((t) => (t?.user._id === message.sender?._id ? null : t));
        if (document.visibilityState === 'visible') markRead();
      }
      if (!stickToBottom.current && message.sender?._id !== user?._id) setShowJump(true);
    },
    [projectId, qc, key, user?._id, markRead]
  );
  useSocketEvent('chat:message', onMessage);

  const onTyping = useCallback(
    ({ projectId: pid, user: who }) => {
      if (pid !== projectId || who._id === user?._id) return;
      setTyping({ user: who, at: Date.now() });
    },
    [projectId, user?._id]
  );
  useSocketEvent('chat:typing', onTyping);
  useEffect(() => {
    if (!typing) return undefined;
    const t = setTimeout(() => setTyping(null), 4000);
    return () => clearTimeout(t);
  }, [typing]);

  // Keep the view pinned to the newest message, and keep position when older pages load above.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prevHeight.current !== null) {
      el.scrollTop += el.scrollHeight - prevHeight.current;
      prevHeight.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, pending.length]);

  const onScroll = () => {
    const el = scrollRef.current;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickToBottom.current = nearBottom;
    if (nearBottom) setShowJump(false);
  };

  const loadOlder = () => {
    prevHeight.current = scrollRef.current?.scrollHeight ?? null;
    query.fetchNextPage();
  };

  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setShowJump(false);
  };

  const deliver = async (item) => {
    setPending((list) => list.map((p) => (p.clientId === item.clientId ? { ...p, status: 'sending', error: null } : p)));
    try {
      const message = await chatApi.send(projectId, { body: item.body, mentions: item.mentions, clientId: item.clientId });
      onMessage({ projectId, message: { ...message, clientId: item.clientId } });
    } catch (err) {
      setPending((list) =>
        list.map((p) => (p.clientId === item.clientId ? { ...p, status: 'failed', error: getErrorMessage(err, 'Not sent') } : p))
      );
    }
  };

  const send = ({ body, mentions }) => {
    const item = { clientId: newClientId(), body, mentions, status: 'sending', createdAt: new Date().toISOString() };
    stickToBottom.current = true;
    setPending((list) => [...list, item]);
    deliver(item);
  };

  const rows = useMemo(() => {
    const out = [];
    let prev = null;
    messages.forEach((m) => {
      const day = friendlyDay(m.createdAt);
      if (!prev || friendlyDay(prev.createdAt) !== day) out.push({ type: 'day', key: `d-${m._id}`, label: day });
      const grouped =
        prev &&
        prev.sender?._id === m.sender?._id &&
        friendlyDay(prev.createdAt) === day &&
        new Date(m.createdAt) - new Date(prev.createdAt) < GROUP_GAP_MS;
      out.push({ type: 'msg', key: m._id, m, grouped });
      prev = m;
    });
    return out;
  }, [messages]);

  return (
    <div className="flex h-[min(72dvh,760px)] min-h-[420px] flex-col overflow-hidden rounded-xl border bg-card shadow-soft">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{project.name} · team chat</p>
          <p className="text-xs text-muted-foreground">
            {members.length} {members.length === 1 ? 'person' : 'people'} can read this chat
          </p>
        </div>
        {!connected && (
          <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground" role="status">
            <WifiOff className="size-3.5" />
            Reconnecting… updates every 10s
          </span>
        )}
      </div>

      <div ref={scrollRef} onScroll={onScroll} className="scrollbar-thin relative flex-1 overflow-y-auto px-3 py-4 sm:px-4" aria-live="polite">
        {query.isLoading ? (
          <div className="space-y-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="size-8 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : query.isError ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <AlertCircle className="size-6 text-destructive" />
            <p className="mt-2 text-sm font-medium">Couldn’t load the conversation</p>
            <p className="mt-1 text-xs text-muted-foreground">{getErrorMessage(query.error)}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => query.refetch()}>
              <RotateCcw />
              Try again
            </Button>
          </div>
        ) : !messages.length && !pending.length ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-org/10 text-org-ink">
              <MessagesSquare className="size-6" />
            </span>
            <p className="mt-3 font-semibold">Start the conversation</p>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              Everyone on {project.name} can read and reply here. Type @ to mention a teammate.
            </p>
          </div>
        ) : (
          <>
            {query.hasNextPage && (
              <div className="mb-3 flex justify-center">
                <Button variant="outline" size="sm" onClick={loadOlder} loading={query.isFetchingNextPage}>
                  Load earlier messages
                </Button>
              </div>
            )}
            <ol className="space-y-0.5">
              {rows.map((r) =>
                r.type === 'day' ? (
                  <li key={r.key} className="my-3 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    <span className="h-px flex-1 bg-border" />
                    {r.label}
                    <span className="h-px flex-1 bg-border" />
                  </li>
                ) : (
                  <li key={r.key} className={cn('group flex gap-3 rounded-lg px-1.5 py-1 hover:bg-muted/40', !r.grouped && 'mt-2')}>
                    {r.grouped ? (
                      <span className="w-8 shrink-0 pt-0.5 text-right text-[10px] tabular-nums text-muted-foreground opacity-0 group-hover:opacity-100">
                        {format(new Date(r.m.createdAt), 'HH:mm')}
                      </span>
                    ) : (
                      <UserAvatar user={r.m.sender || { name: 'Deleted user' }} size="sm" className="mt-0.5 size-8" />
                    )}
                    <div className="min-w-0 flex-1">
                      {!r.grouped && (
                        <p className="flex items-baseline gap-2 text-sm">
                          <span className="font-semibold">{r.m.sender?.name || 'Deleted user'}</span>
                          <time dateTime={r.m.createdAt} className="text-[11px] text-muted-foreground" title={format(new Date(r.m.createdAt), 'd MMM yyyy, HH:mm')}>
                            {format(new Date(r.m.createdAt), 'HH:mm')}
                          </time>
                        </p>
                      )}
                      <MessageBody body={r.m.body} mentions={r.m.mentions} meId={user?._id} />
                    </div>
                  </li>
                )
              )}
              {pending.map((p) => (
                <li key={p.clientId} className="mt-2 flex gap-3 px-1.5 py-1">
                  <UserAvatar user={user} size="sm" className="mt-0.5 size-8 opacity-70" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm">
                      <span className="font-semibold">{user?.name}</span>
                      {p.status === 'sending' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Loader2 className="size-3 animate-spin" /> Sending…
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-destructive">
                          <AlertCircle className="size-3" /> {p.error}
                        </span>
                      )}
                    </p>
                    <p className={cn('whitespace-pre-wrap break-words text-sm', p.status === 'sending' && 'text-muted-foreground')}>{p.body}</p>
                    {p.status === 'failed' && (
                      <div className="mt-1 flex gap-2">
                        <Button variant="outline" size="sm" className="h-7" onClick={() => deliver(p)}>
                          <RotateCcw />
                          Retry
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7" onClick={() => setPending((l) => l.filter((x) => x.clientId !== p.clientId))}>
                          Discard
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
        {showJump && (
          <button
            onClick={jumpToBottom}
            className="focus-ring sticky bottom-2 left-1/2 mx-auto flex -translate-x-0 items-center gap-1.5 rounded-full bg-org px-3 py-1.5 text-xs font-medium text-org-foreground shadow-lift"
          >
            <ArrowDown className="size-3.5" /> New messages
          </button>
        )}
      </div>

      <div className="h-5 px-4 text-xs text-muted-foreground" aria-live="polite">
        {typing && `${typing.user.name} is typing…`}
      </div>
      <Composer projectId={projectId} members={members} meId={user?._id} onSend={send} />
    </div>
  );
}
