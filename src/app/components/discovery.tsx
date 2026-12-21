import { useState, useEffect } from 'react';
import {
  Activity,
  Radio,
  MessageSquare,
  BookOpen,
  Loader,
  RefreshCw,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import api from '../../services/api';
import { PublicBooksModal } from './PublicBooksModal';

interface FriendPageItem {
  glimpse: {
    id: string;
    userId: string;
    pageType?: 'daily' | 'moment';
    collagePhotos?: string[];
    answers?: Array<{ question: string; answer: string }>;
    pageNumber?: number;
    photoUrl: string;
    caption: string;
    mood: string;
    likes: number;
    trembles: number;
    resonates: number;
    commentCount: number;
    createdAt: string;
  };
  user: {
    id: string;
    username?: string;
    name: string;
    profilePhoto?: string | null;
    age?: number;
    displayBookId?: string | null;
  };
  hasLiked: boolean;
  hasTrembled: boolean;
  hasResonated: boolean;
}

interface DiscoveryProps {
  onLike?: (profile: any) => void;
  onPass?: (profile: any) => void;
  onSuperLike?: (profile: any) => void;
  onUndo?: (profile: any, action: 'like' | 'pass' | 'superlike') => void;
}

export function Discovery(_props: DiscoveryProps) {
  const [items, setItems] = useState<FriendPageItem[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);

  // Margin notes (comments) drawer
  const [activeNotePage, setActiveNotePage] = useState<FriendPageItem | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  useEffect(() => {
    loadFriendsFeed();
  }, []);

  const loadFriendsFeed = async () => {
    try {
      setLoading(true);
      const res: any = await api.glimpses.getFriendsFeed(40);
      if (res.success && Array.isArray(res.data)) {
        setItems(res.data);
        setFriendCount(res.friendCount || 0);
      }
    } catch (err) {
      console.error('Failed to load friends feed:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleTremble = async (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.glimpse.id === id
          ? {
              ...item,
              hasTrembled: true,
              glimpse: {
                ...item.glimpse,
                trembles: item.hasTrembled ? item.glimpse.trembles : item.glimpse.trembles + 1,
              },
            }
          : item
      )
    );
    try {
      const res: any = await api.glimpses.tremble(id);
      if (res.success && typeof res.trembles === 'number') {
        setItems((prev) =>
          prev.map((item) =>
            item.glimpse.id === id
              ? { ...item, glimpse: { ...item.glimpse, trembles: res.trembles } }
              : item
          )
        );
      }
    } catch {
      loadFriendsFeed();
    }
  };

  const handleResonate = async (id: string) => {
    const target = items.find((i) => i.glimpse.id === id);
    if (!target) return;
    const next = !target.hasResonated;
    setItems((prev) =>
      prev.map((item) =>
        item.glimpse.id === id
          ? {
              ...item,
              hasResonated: next,
              glimpse: {
                ...item.glimpse,
                resonates: Math.max(0, item.glimpse.resonates + (next ? 1 : -1)),
              },
            }
          : item
      )
    );
    try {
      const res: any = await api.glimpses.resonate(id);
      if (res.success && typeof res.resonates === 'number') {
        setItems((prev) =>
          prev.map((item) =>
            item.glimpse.id === id
              ? { ...item, hasResonated: Boolean(res.resonated), glimpse: { ...item.glimpse, resonates: res.resonates } }
              : item
          )
        );
      }
    } catch {
      loadFriendsFeed();
    }
  };

  const openNotes = async (item: FriendPageItem) => {
    setActiveNotePage(item);
    setCommentText('');
    try {
      const res = await api.glimpses.getComments(item.glimpse.id);
      if (res.success && Array.isArray(res.data)) setComments(res.data);
      else setComments([]);
    } catch {
      setComments([]);
    }
  };

  const submitNote = async () => {
    if (!activeNotePage || !commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const res: any = await api.glimpses.comment(activeNotePage.glimpse.id, commentText.trim());
      if (res.success && res.data) {
        setComments((prev) => [...prev, res.data]);
        setItems((prev) =>
          prev.map((it) =>
            it.glimpse.id === activeNotePage.glimpse.id
              ? { ...it, glimpse: { ...it.glimpse, commentCount: res.commentCount ?? it.glimpse.commentCount + 1 } }
              : it
          )
        );
        setCommentText('');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  if (loading) {
    return (
      <div className="h-full bg-[#F1EDE4] flex items-center justify-center">
        <div className="text-center">
          <Loader className="animate-spin mx-auto mb-3 text-[#1A1918]" size={24} />
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6A63]">Loading friends</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full bg-[#F1EDE4] overflow-y-auto">
      {viewingUserId && (
        <PublicBooksModal userId={viewingUserId} onClose={() => setViewingUserId(null)} />
      )}

      {/* Minimal Editorial Header */}
      <header className="sticky top-0 z-20 bg-[#FAF8F4]/95 backdrop-blur-md border-b border-[#E6E1D7]">
        <div className="max-w-xl mx-auto px-5 py-3.5 flex items-center justify-between">
          <div>
            <h1 className="font-serif text-[22px] text-[#1A1918] leading-none">Discover</h1>
            <p className="text-[9px] uppercase tracking-[0.18em] text-[#787268] mt-1">
              {friendCount > 0
                ? `${friendCount} ${friendCount === 1 ? 'friend' : 'friends'} · latest pages`
                : 'Your friends’ pages'}
            </p>
          </div>
          <button
            onClick={loadFriendsFeed}
            title="Refresh friends feed"
            className="h-8 w-8 border border-[#CFC9BC] text-[#1A1918] flex items-center justify-center hover:bg-[#E7E2D7] transition-colors"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </header>

      {/* Empty States */}
      {items.length === 0 ? (
        <div className="max-w-md mx-auto px-6 py-20 text-center">
          <div className="bg-[#FAF8F4] border border-[#CFC9BC] p-8 shadow-sm">
            <BookOpen size={28} strokeWidth={1.4} className="mx-auto mb-3 text-[#787268]" />
            <h2 className="font-serif text-xl text-[#1A1918] mb-2">
              {friendCount === 0 ? 'No friends yet' : 'Quiet for now'}
            </h2>
            <p className="text-xs text-[#6E6A63] leading-relaxed">
              {friendCount === 0
                ? 'Open the Pages tab to turn through random peoples’ pages. Tear a page to send a paper plane — once accepted, their pages appear here.'
                : 'Your friends have not posted any public pages yet.'}
            </p>
          </div>
        </div>
      ) : (
        /* Downward-scrolling Friends Content Stream */
        <div className="max-w-xl mx-auto px-4 py-5 pb-28 space-y-6">
          {items.map((item) => {
            const imgs =
              item.glimpse.collagePhotos && item.glimpse.collagePhotos.length > 0
                ? item.glimpse.collagePhotos
                : item.glimpse.photoUrl
                ? [item.glimpse.photoUrl]
                : [];
            const isDaily = item.glimpse.pageType === 'daily';

            return (
              <article
                key={item.glimpse.id}
                className="bg-[#FAF8F4] border border-[#DDD7CB] shadow-[0_8px_24px_rgba(26,25,24,0.08)] overflow-hidden"
              >
                {/* Author Header */}
                <div className="px-4 py-3 border-b border-[#E6E1D7] flex items-center justify-between gap-3">
                  <button
                    onClick={() => setViewingUserId(item.user.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 group"
                  >
                    <img
                      src={item.user.profilePhoto || `https://i.pravatar.cc/150?u=${item.user.id}`}
                      alt={item.user.name}
                      className="w-9 h-9 rounded-full object-cover border border-[#CFC9BC]"
                    />
                    <div className="min-w-0">
                      <p className="font-serif text-[14px] text-[#1A1918] truncate group-hover:underline">
                        {item.user.name}
                      </p>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-[#787268] truncate">
                        {item.user.username ? `@${item.user.username}` : ''}
                        {formatDate(item.glimpse.createdAt) ? ` — ${formatDate(item.glimpse.createdAt)}` : ''}
                      </p>
                    </div>
                  </button>
                  <span className="text-[9px] uppercase tracking-[0.14em] text-[#787268] flex-shrink-0">
                    {isDaily ? 'Daily Page' : 'Moment'} · p. {String(item.glimpse.pageNumber || 1).padStart(2, '0')}
                  </span>
                </div>

                {/* Clickable Photo / Collage -> Opens Display Book */}
                <button
                  type="button"
                  onClick={() => setViewingUserId(item.user.id)}
                  className="block w-full bg-[#DED9CF]"
                  title="Open their Display Book"
                >
                  <div className={`grid gap-[2px] ${imgs.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {imgs.slice(0, 4).map((src, i) => (
                      <img
                        key={src + i}
                        src={src}
                        alt="Friend page"
                        className={`w-full object-cover bg-[#ECE8E0] ${
                          imgs.length === 1
                            ? 'aspect-[4/5]'
                            : imgs.length === 3 && i === 0
                            ? 'col-span-2 aspect-[16/9]'
                            : 'aspect-square'
                        }`}
                      />
                    ))}
                  </div>
                </button>

                {/* Journal Notes & Caption */}
                <div className="px-4 py-3 space-y-2">
                  {item.glimpse.answers && item.glimpse.answers.length > 0 && (
                    <div className="space-y-1 pb-2 border-b border-[#E6E1D7]">
                      {item.glimpse.answers.map((qa, i) => (
                        <p key={i} className="text-xs text-[#4E4A44]">
                          <span className="uppercase tracking-[0.06em] text-[9px] text-[#8B8478] mr-1.5">
                            {qa.question}
                          </span>
                          <span className="font-serif italic text-[#1A1918]">{qa.answer}</span>
                        </p>
                      ))}
                    </div>
                  )}

                  {item.glimpse.caption && (
                    <p className="text-sm font-serif text-[#1A1918] leading-snug">
                      {item.glimpse.caption}
                      {item.glimpse.mood && (
                        <span className="ml-2 text-[10px] font-sans uppercase tracking-[0.12em] text-[#787268]">
                          {item.glimpse.mood}
                        </span>
                      )}
                    </p>
                  )}

                  {/* Friends Action Bar: Tremble · Resonate · Notes */}
                  <div className="pt-2 border-t border-[#E6E1D7] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleTremble(item.glimpse.id)}
                        className={`h-9 px-3 border text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 transition-colors ${
                          item.hasTrembled
                            ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4]'
                            : 'bg-white border-[#CFC9BC] text-[#1A1918] hover:bg-[#EAE5DA]'
                        }`}
                      >
                        <Activity size={13} />
                        Tremble {item.glimpse.trembles > 0 ? `(${item.glimpse.trembles})` : ''}
                      </button>

                      <button
                        onClick={() => handleResonate(item.glimpse.id)}
                        className={`h-9 px-3 border text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 transition-colors ${
                          item.hasResonated
                            ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4]'
                            : 'bg-white border-[#CFC9BC] text-[#1A1918] hover:bg-[#EAE5DA]'
                        }`}
                      >
                        <Radio size={13} />
                        Resonate {item.glimpse.resonates > 0 ? `(${item.glimpse.resonates})` : ''}
                      </button>
                    </div>

                    <button
                      onClick={() => openNotes(item)}
                      className="h-9 px-3 border border-[#CFC9BC] bg-white text-[#1A1918] text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 hover:bg-[#EAE5DA] transition-colors"
                    >
                      <MessageSquare size={13} />
                      {item.glimpse.commentCount || 0}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Margin Notes Drawer */}
      <AnimatePresence>
        {activeNotePage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[180] bg-black/45 flex items-end justify-center"
            onClick={() => setActiveNotePage(null)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.25 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#FAF8F4] border-t border-[#CFC9BC] p-5 max-h-[65vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D7]">
                <h3 className="font-serif text-lg text-[#1A1918]">Margin Notes</h3>
                <button onClick={() => setActiveNotePage(null)} className="p-1 text-[#6E6A63] hover:text-[#1A1918]">
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-3 space-y-3">
                {comments.length === 0 ? (
                  <p className="text-xs italic font-serif text-[#787268] text-center py-6">
                    No margin notes yet.
                  </p>
                ) : (
                  comments.map((c: any) => (
                    <div key={c.id} className="pb-2.5 border-b border-[#EBE6DC] last:border-0">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#787268] mb-0.5">
                        {c.user?.name || c.user?.username || 'Friend'}
                      </p>
                      <p className="text-sm font-serif text-[#1A1918]">{c.content}</p>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitNote();
                }}
                className="flex gap-2 pt-3 border-t border-[#E6E1D7]"
              >
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Leave a note..."
                  className="flex-1 px-3 py-2 bg-white border border-[#CFC9BC] text-sm font-serif focus:outline-none focus:border-[#1A1918]"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim() || postingComment}
                  className="px-4 py-2 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em] disabled:opacity-40"
                >
                  {postingComment ? '...' : 'Add'}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
