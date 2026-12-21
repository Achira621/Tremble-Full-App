import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, ArrowLeft, Loader, MessageCircle, Check, X, Inbox } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import api, { Message } from '../../services/api';

interface ChatUser {
  id: string;
  username?: string;
  name?: string;
  fullName?: string;
  profile_photo?: string | null;
  photos?: any[];
  age?: number;
}

interface ChatItem {
  user: ChatUser;
  lastMessage?: Message;
  unread: number;
}

interface IncomingRequest {
  matchId: string;
  createdAt: string;
  user: ChatUser;
}

interface MessagesProps {
  currentUserId: string;
}

function getUserAvatar(user: ChatUser): string {
  if (user.profile_photo) return user.profile_photo;
  const first = Array.isArray(user.photos) ? user.photos[0] : null;
  if (typeof first === 'string' && first) return first;
  if (first && typeof first === 'object' && first.url) return first.url;
  return `https://i.pravatar.cc/150?u=${user.id}`;
}

function getDisplayName(user: ChatUser): string {
  return user.name || user.fullName || user.username || 'User';
}

function formatTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getHistoryKey(myId: string, otherId: string): string {
  return `tremble_chat_history_${myId}_${otherId}`;
}

function loadCachedHistory(myId: string, otherId: string): Message[] {
  try {
    const raw = localStorage.getItem(getHistoryKey(myId, otherId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCachedHistory(myId: string, otherId: string, msgs: Message[]): void {
  try {
    localStorage.setItem(getHistoryKey(myId, otherId), JSON.stringify(msgs));
  } catch {
    // ignore storage quota errors
  }
}

function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const m of existing) {
    const key = String(m.id || m._id || `${m.senderId}_${m.createdAt}`);
    byId.set(key, m);
  }
  for (const m of incoming) {
    const key = String(m.id || m._id || `${m.senderId}_${m.createdAt}`);
    byId.set(key, m);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export function Messages({ currentUserId }: MessagesProps) {
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [conversations, setConversations] = useState<ChatItem[]>([]);
  const [people, setPeople] = useState<ChatUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<ChatUser | null>(null);
  const [thread, setThread] = useState<Message[]>([]);
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [otherTyping, setOtherTyping] = useState(false);
  const lastTypingSentRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadSidebar = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [convRes, peopleRes, incRes] = await Promise.all([
        api.messages.getConversations(),
        api.messages.getPeople(),
        api.matches.getIncoming(),
      ]);

      if (incRes.success && Array.isArray(incRes.data)) {
        setIncoming(incRes.data);
      }

      const convItems: ChatItem[] =
        convRes.success && Array.isArray(convRes.data)
          ? convRes.data.map((c: any) => ({
              user: c.otherUser,
              lastMessage: c.lastMessage,
              unread: c.unreadCount || 0,
            }))
          : [];
      setConversations(convItems);

      if (peopleRes.success && Array.isArray(peopleRes.data)) {
        setPeople(peopleRes.data as any);
      }
    } catch (error) {
      console.error('Failed to load chats:', error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadThread = useCallback(
    async (otherUserId: string, silent = false) => {
      try {
        if (!silent) {
          const cached = loadCachedHistory(currentUserId, otherUserId);
          if (cached.length > 0) setThread(cached);
          else setLoadingThread(true);
        }
        const res: any = await api.messages.getMessages(otherUserId);
        if (res.success && Array.isArray(res.data)) {
          setThread((prev) => {
            const merged = mergeMessages(prev, res.data);
            saveCachedHistory(currentUserId, otherUserId, merged);
            return merged;
          });
          setOtherTyping(Boolean(res.otherUserTyping));
        }
      } catch (error) {
        console.error('Failed to load messages:', error);
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [currentUserId]
  );

  useEffect(() => {
    loadSidebar();
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        if (!document.hidden) loadSidebar(true);
      }, 10000);
    };
    const onVisibility = () => {
      if (!document.hidden) {
        loadSidebar(true);
        start();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadSidebar]);

  useEffect(() => {
    if (!selectedUser) return;
    setOtherTyping(false);
    loadThread(selectedUser.id);

    let lastActivityAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled || document.hidden) return;
      const idleMs = Date.now() - lastActivityAt;
      const delay = idleMs < 45_000 ? 2500 : idleMs < 120_000 ? 6000 : 12_000;
      timer = setTimeout(async () => {
        if (!cancelled && !document.hidden) {
          await loadThread(selectedUser.id, true);
        }
        scheduleNext();
      }, delay);
    };

    const onVisibility = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (!document.hidden && !cancelled) {
        lastActivityAt = Date.now();
        loadThread(selectedUser.id, true);
        scheduleNext();
      }
    };

    const onActivity = () => {
      lastActivityAt = Date.now();
    };

    scheduleNext();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onActivity, { passive: true });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onActivity);
    };
  }, [selectedUser, loadThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread, selectedUser]);

  const handleSelectUser = (user: ChatUser) => {
    setSelectedUser(user);
    setSendError('');
    setConversations((prev) =>
      prev.map((c) => (c.user.id === user.id ? { ...c, unread: 0 } : c))
    );
  };

  const handleAcceptRequest = async (req: IncomingRequest) => {
    setIncoming((prev) => prev.filter((r) => r.matchId !== req.matchId));
    try {
      const res = await api.matches.accept(req.matchId);
      if (res.success) {
        handleSelectUser(req.user);
        loadSidebar(true);
      }
    } catch {
      loadSidebar(true);
    }
  };

  const handleDeclineRequest = async (req: IncomingRequest) => {
    setIncoming((prev) => prev.filter((r) => r.matchId !== req.matchId));
    try {
      await api.matches.decline(req.matchId);
    } catch {
      loadSidebar(true);
    }
  };

  const handleInputChange = (value: string) => {
    setMessageText(value);
    if (!selectedUser) return;
    const now = Date.now();
    if (value.trim() && now - lastTypingSentRef.current > 2000) {
      lastTypingSentRef.current = now;
      api.messages.setTyping(selectedUser.id, true);
    }
  };

  const handleSendMessage = async () => {
    const trimmed = messageText.trim();
    if (!trimmed || !selectedUser || sending) return;

    setSending(true);
    setSendError('');
    try {
      const res = await api.messages.send(selectedUser.id, trimmed);
      if (res.success && res.data) {
        setThread((prev) => {
          const merged = mergeMessages(prev, [res.data as Message]);
          saveCachedHistory(currentUserId, selectedUser.id, merged);
          return merged;
        });
        setMessageText('');
        api.messages.setTyping(selectedUser.id, false);
        loadSidebar(true);
      } else {
        setSendError(res.error || 'Could not send message');
      }
    } catch (error: any) {
      setSendError(error?.message || 'Network error');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-[#F1EDE4]">
        <Loader className="animate-spin text-[#1A1918]" size={26} />
      </div>
    );
  }

  const activeIds = new Set(conversations.map((c) => c.user.id));
  const otherPeople = people.filter((p) => !activeIds.has(p.id));

  return (
    <div className="h-full flex bg-[#FAF8F4] overflow-hidden">
      {/* Left Sidebar: Incoming Paper Planes + Chats + People */}
      <div
        className={`${selectedUser ? 'hidden md:flex' : 'flex'} w-full md:w-96 border-r border-[#E6E1D7] flex-col bg-[#FAF8F4]`}
      >
        <div className="px-5 py-4 border-b border-[#E6E1D7] flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-serif text-[#1A1918] leading-none">Messages</h1>
            <p className="text-[9px] uppercase tracking-[0.16em] text-[#787268] mt-1">
              {incoming.length > 0 ? `${incoming.length} incoming request${incoming.length === 1 ? '' : 's'}` : 'Letters & notes'}
            </p>
          </div>
        </div>

        {/* pb-28 ensures bottom floating pill nav never overlaps last item */}
        <div className="flex-1 overflow-y-auto pb-28">
          {/* Incoming Paper Plane Friend Requests (2-sided accept / decline) */}
          {incoming.length > 0 && (
            <div className="border-b border-[#DDD7CB] bg-[#F4F0E7]">
              <div className="px-5 pt-3.5 pb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#1A1918]">
                <Inbox size={12} />
                Incoming Paper Planes ({incoming.length})
              </div>
              <AnimatePresence initial={false}>
              {incoming.map((req) => (
                <motion.div
                  key={req.matchId}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, x: -30, height: 0 }}
                  transition={{ duration: 0.22 }}
                  className="px-5 py-3 flex items-center gap-3 border-t border-[#E6E1D7] overflow-hidden"
                >
                  <img
                    src={getUserAvatar(req.user)}
                    alt={getDisplayName(req.user)}
                    className="w-11 h-11 rounded-full object-cover border border-[#CFC9BC] flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-serif text-sm text-[#1A1918] truncate">{getDisplayName(req.user)}</p>
                    <p className="text-[10px] uppercase tracking-[0.1em] text-[#787268] truncate">
                      Tore a page to connect
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      onClick={() => handleAcceptRequest(req)}
                      title="Accept request"
                      className="h-8 px-2.5 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.1em] flex items-center gap-1 hover:bg-[#33312E]"
                    >
                      <Check size={12} />
                      Accept
                    </button>
                    <button
                      onClick={() => handleDeclineRequest(req)}
                      title="Decline request"
                      className="h-8 w-8 border border-[#CFC9BC] bg-white text-[#4E4A44] flex items-center justify-center hover:bg-[#EAE5DA]"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </motion.div>
              ))}
              </AnimatePresence>
            </div>
          )}

          {conversations.length > 0 && (
            <div>
              <div className="px-5 pt-4 pb-1 text-[10px] font-semibold text-[#787268] uppercase tracking-[0.16em]">
                Chats
              </div>
              {conversations.map((conv) => (
                <button
                  key={conv.user.id}
                  onClick={() => handleSelectUser(conv.user)}
                  className={`w-full px-5 py-3.5 flex items-center gap-3 hover:bg-[#F1EDE4] transition-colors border-b border-[#EBE6DC] text-left ${
                    selectedUser?.id === conv.user.id ? 'bg-[#EDE8DD]' : ''
                  }`}
                >
                  <img
                    src={getUserAvatar(conv.user)}
                    alt={getDisplayName(conv.user)}
                    className="w-11 h-11 rounded-full object-cover border border-[#D4CEC2] flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif text-[15px] text-[#1A1918] truncate">
                        {getDisplayName(conv.user)}
                      </span>
                      <span className="text-[10px] text-[#787268] flex-shrink-0">
                        {formatTime(conv.lastMessage?.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#6E6A63] truncate">
                      {conv.lastMessage?.senderId === currentUserId ? 'You: ' : ''}
                      {conv.lastMessage?.content || ''}
                    </p>
                  </div>
                  {conv.unread > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#1A1918] text-[#FAF8F4] text-[10px] font-semibold flex items-center justify-center">
                      {conv.unread}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {otherPeople.length > 0 && (
            <div>
              <div className="px-5 pt-4 pb-1 text-[10px] font-semibold text-[#787268] uppercase tracking-[0.16em]">
                Partners
              </div>
              {otherPeople.map((person) => (
                <button
                  key={person.id}
                  onClick={() => handleSelectUser(person)}
                  className={`w-full px-5 py-3.5 flex items-center gap-3 hover:bg-[#F1EDE4] transition-colors border-b border-[#EBE6DC] text-left ${
                    selectedUser?.id === person.id ? 'bg-[#EDE8DD]' : ''
                  }`}
                >
                  <img
                    src={getUserAvatar(person)}
                    alt={getDisplayName(person)}
                    className="w-11 h-11 rounded-full object-cover border border-[#D4CEC2] flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-serif text-[15px] text-[#1A1918] truncate">
                      {getDisplayName(person)}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.1em] text-[#787268] truncate">
                      @{person.username || 'user'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {incoming.length === 0 && conversations.length === 0 && otherPeople.length === 0 && (
            <div className="p-10 text-center text-[#787268]">
              <MessageCircle className="mx-auto mb-3 opacity-40" size={36} strokeWidth={1.4} />
              <p className="text-sm font-serif">Only accepted partners can chat.</p>
              <p className="text-xs text-[#8B8478] mt-1">Accept a paper plane in Discover’s Plane Bin or share your ISBN.</p>
            </div>
          )}
        </div>
      </div>

      {/* Right Pane: Active Chat Thread */}
      <div className={`${selectedUser ? 'flex' : 'hidden md:flex'} flex-1 flex-col bg-[#F1EDE4] min-h-0`}>
        {!selectedUser ? (
          <div className="flex-1 flex flex-col items-center justify-center text-[#787268] p-8 text-center pb-28">
            <MessageCircle size={36} strokeWidth={1.3} className="mb-3 opacity-40" />
            <p className="text-lg font-serif text-[#1A1918]">Select a conversation</p>
            <p className="text-xs mt-1">Accept an incoming paper plane or message anyone from the directory.</p>
          </div>
        ) : (
          <>
            <div className="bg-[#FAF8F4] border-b border-[#E6E1D7] px-4 py-3 flex items-center gap-3 shrink-0">
              <button
                onClick={() => setSelectedUser(null)}
                className="md:hidden p-1.5 -ml-1 text-[#1A1918] hover:bg-[#EBE6DC] rounded-full"
              >
                <ArrowLeft size={20} />
              </button>
              <img
                src={getUserAvatar(selectedUser)}
                alt={getDisplayName(selectedUser)}
                className="w-9 h-9 rounded-full object-cover border border-[#CFC9BC]"
              />
              <div>
                <h2 className="font-serif text-[16px] text-[#1A1918] leading-tight">{getDisplayName(selectedUser)}</h2>
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#787268]">
                  {otherTyping ? (
                    <span className="text-[#1A1918] font-semibold">typing...</span>
                  ) : (
                    `@${selectedUser.username || 'user'} — ${thread.length} saved`
                  )}
                </p>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
              {loadingThread ? (
                <div className="flex justify-center py-8">
                  <Loader className="animate-spin text-[#1A1918]" size={22} />
                </div>
              ) : thread.length === 0 ? (
                <div className="text-center py-12 text-[#787268]">
                  <p className="text-sm font-serif italic">No notes exchanged with {getDisplayName(selectedUser)} yet.</p>
                </div>
              ) : (
                thread.map((msg) => {
                  const isMine = msg.senderId === currentUserId;
                  return (
                    <motion.div
                      key={msg.id || msg._id}
                      initial={{ opacity: 0, y: 10, x: isMine ? 10 : -10, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-4 py-2.5 border ${
                          isMine
                            ? 'bg-[#1A1918] text-[#FAF8F4] border-[#1A1918] rounded-2xl rounded-br-sm'
                            : 'bg-[#FAF8F4] text-[#1A1918] border-[#DED9CF] rounded-2xl rounded-bl-sm'
                        }`}
                      >
                        <p className="text-sm font-serif whitespace-pre-wrap break-words">{msg.content}</p>
                        <p className={`text-[9px] uppercase tracking-[0.08em] mt-1 ${isMine ? 'text-[#A6A096] text-right' : 'text-[#8B8478]'}`}>
                          {formatTime(msg.createdAt)}
                        </p>
                      </div>
                    </motion.div>
                  );
                })
              )}

              {otherTyping && (
                <div className="flex justify-start">
                  <div className="bg-[#FAF8F4] border border-[#DED9CF] rounded-2xl rounded-bl-sm px-4 py-2 flex items-center gap-1.5">
                    <span className="text-[11px] font-serif italic text-[#6E6A63] mr-1">
                      {getDisplayName(selectedUser)} is writing
                    </span>
                    <span className="w-1 h-1 bg-[#1A1918] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1 h-1 bg-[#1A1918] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1 h-1 bg-[#1A1918] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Input Bar — pb-24 lifts it cleanly ABOVE the floating pill nav bar */}
            <div className="shrink-0 bg-[#FAF8F4] border-t border-[#E6E1D7] px-3 pt-3 pb-24">
              {sendError && <p className="text-xs text-red-700 mb-2 px-1">{sendError}</p>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2 max-w-2xl mx-auto"
              >
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder={`Write to ${getDisplayName(selectedUser)}...`}
                  className="flex-1 px-4 py-2.5 rounded-full bg-white border border-[#CFC9BC] text-sm font-serif focus:outline-none focus:border-[#1A1918]"
                />
                <motion.button
                  whileTap={{ scale: 0.88, x: 3, y: -3 }}
                  type="submit"
                  disabled={!messageText.trim() || sending}
                  className="w-10 h-10 rounded-full bg-[#1A1918] text-[#FAF8F4] flex items-center justify-center disabled:opacity-40 hover:bg-[#33312E] transition-colors flex-shrink-0"
                >
                  {sending ? <Loader className="animate-spin" size={16} /> : <Send size={16} />}
                </motion.button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
