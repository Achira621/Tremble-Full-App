import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, ArrowLeft, Loader, MessageCircle } from 'lucide-react';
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
      const [convRes, peopleRes] = await Promise.all([
        api.messages.getConversations(),
        api.messages.getPeople(),
      ]);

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

  const loadThread = useCallback(async (otherUserId: string, silent = false) => {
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
  }, [currentUserId]);

  // Initial load + periodic refresh for live conversations list
  useEffect(() => {
    loadSidebar();
    const timer = setInterval(() => loadSidebar(true), 8000);
    return () => clearInterval(timer);
  }, [loadSidebar]);

  // Load selected thread + poll every 2.5s for live delivery & typing indicator
  useEffect(() => {
    if (!selectedUser) return;
    setOtherTyping(false);
    loadThread(selectedUser.id);
    const timer = setInterval(() => loadThread(selectedUser.id, true), 2500);
    return () => clearInterval(timer);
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
      <div className="h-full flex items-center justify-center bg-gradient-to-br from-pink-50 via-purple-50 to-blue-50">
        <Loader className="animate-spin text-purple-600" size={32} />
      </div>
    );
  }

  const activeIds = new Set(conversations.map((c) => c.user.id));
  const otherPeople = people.filter((p) => !activeIds.has(p.id));

  return (
    <div className="h-full flex bg-white">
      {/* Left Sidebar: Active Conversations + People */}
      <div className={`${selectedUser ? 'hidden md:flex' : 'flex'} w-full md:w-96 border-r border-gray-200 flex-col`}>
        <div className="p-4 border-b border-gray-200">
          <h1 className="text-2xl font-bold bg-gradient-to-r from-pink-600 to-purple-600 bg-clip-text text-transparent">
            Messages
          </h1>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length > 0 && (
            <div>
              <div className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                Chats
              </div>
              {conversations.map((conv) => (
                <button
                  key={conv.user.id}
                  onClick={() => handleSelectUser(conv.user)}
                  className={`w-full p-4 flex items-center gap-3 hover:bg-gray-50 transition-colors border-b border-gray-100 text-left ${
                    selectedUser?.id === conv.user.id ? 'bg-purple-50' : ''
                  }`}
                >
                  <img
                    src={getUserAvatar(conv.user)}
                    alt={getDisplayName(conv.user)}
                    className="w-12 h-12 rounded-full object-cover flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900 truncate">
                        {getDisplayName(conv.user)}
                      </span>
                      <span className="text-[11px] text-gray-400 flex-shrink-0">
                        {formatTime(conv.lastMessage?.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-gray-500 truncate">
                      {conv.lastMessage?.senderId === currentUserId ? 'You: ' : ''}
                      {conv.lastMessage?.content || ''}
                    </p>
                  </div>
                  {conv.unread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-pink-500 text-white text-xs font-bold flex items-center justify-center">
                      {conv.unread}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {otherPeople.length > 0 && (
            <div>
              <div className="px-4 pt-4 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                People on Tremble
              </div>
              {otherPeople.map((person) => (
                <button
                  key={person.id}
                  onClick={() => handleSelectUser(person)}
                  className={`w-full p-4 flex items-center gap-3 hover:bg-gray-50 transition-colors border-b border-gray-100 text-left ${
                    selectedUser?.id === person.id ? 'bg-purple-50' : ''
                  }`}
                >
                  <img
                    src={getUserAvatar(person)}
                    alt={getDisplayName(person)}
                    className="w-12 h-12 rounded-full object-cover flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-gray-900 truncate">
                      {getDisplayName(person)}
                    </div>
                    <div className="text-xs text-gray-500 truncate">
                      @{person.username || 'user'} · Tap to say hi
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {conversations.length === 0 && otherPeople.length === 0 && (
            <div className="p-8 text-center text-gray-500">
              <MessageCircle className="mx-auto mb-3 text-gray-300" size={40} />
              <p>No people available to message yet.</p>
            </div>
          )}
        </div>
      </div>

      {/* Right Pane: Active Chat Thread */}
      <div className={`${selectedUser ? 'flex' : 'hidden md:flex'} flex-1 flex-col bg-gray-50`}>
        {!selectedUser ? (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8 text-center">
            <MessageCircle size={48} className="mb-3 opacity-40" />
            <p className="text-lg font-medium text-gray-600">Select a conversation</p>
            <p className="text-sm mt-1">Pick anyone from the list to send a real message.</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3">
              <button
                onClick={() => setSelectedUser(null)}
                className="md:hidden p-2 -ml-2 rounded-full hover:bg-gray-100"
              >
                <ArrowLeft size={20} />
              </button>
              <img
                src={getUserAvatar(selectedUser)}
                alt={getDisplayName(selectedUser)}
                className="w-10 h-10 rounded-full object-cover"
              />
              <div>
                <h2 className="font-semibold text-gray-900">{getDisplayName(selectedUser)}</h2>
                <p className="text-xs text-gray-500">
                  {otherTyping ? (
                    <span className="text-purple-600 font-medium">typing...</span>
                  ) : (
                    `@${selectedUser.username || 'user'} · ${thread.length} saved`
                  )}
                </p>
              </div>
            </div>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingThread ? (
                <div className="flex justify-center py-8">
                  <Loader className="animate-spin text-purple-500" size={24} />
                </div>
              ) : thread.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <p>No messages yet with {getDisplayName(selectedUser)}.</p>
                  <p className="text-sm mt-1">Say hello to start the conversation!</p>
                </div>
              ) : (
                thread.map((msg) => {
                  const isMine = msg.senderId === currentUserId;
                  return (
                    <div
                      key={msg.id || msg._id}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[75%] px-4 py-2.5 rounded-2xl shadow-sm ${
                          isMine
                            ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white rounded-br-sm'
                            : 'bg-white text-gray-900 border border-gray-100 rounded-bl-sm'
                        }`}
                      >
                        <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                        <p
                          className={`text-[10px] mt-1 ${
                            isMine ? 'text-white/75 text-right' : 'text-gray-400'
                          }`}
                        >
                          {formatTime(msg.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              {otherTyping && (
                <div className="flex justify-start">
                  <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-2.5 shadow-sm flex items-center gap-1.5">
                    <span className="text-xs text-gray-500 mr-1">{getDisplayName(selectedUser)} is typing</span>
                    <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <div className="bg-white border-t border-gray-200 p-3">
              {sendError && (
                <p className="text-xs text-red-500 mb-2 px-1">{sendError}</p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder={`Message ${getDisplayName(selectedUser)}...`}
                  className="flex-1 px-4 py-2.5 rounded-full bg-gray-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                />
                <button
                  type="submit"
                  disabled={!messageText.trim() || sending}
                  className="w-10 h-10 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white flex items-center justify-center disabled:opacity-40 hover:scale-105 transition-transform"
                >
                  {sending ? <Loader className="animate-spin" size={18} /> : <Send size={18} />}
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
