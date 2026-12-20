import { useState, useEffect, useRef } from 'react';
import {
  Heart,
  MessageCircle,
  Scissors,
  ArrowRight,
  RotateCcw,
  BookOpen,
  Sparkles,
  Loader,
  Check,
  RefreshCw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import api from '../../services/api';
import { UndoStack } from '../../utils/undoStack';
import { PublicBooksModal } from './PublicBooksModal';

interface GlimpsePost {
  glimpse: {
    id: string;
    userId: string;
    bookId?: string | null;
    pageType?: 'daily' | 'moment';
    collagePhotos?: string[];
    answers?: Array<{ question: string; answer: string }>;
    isPublic?: boolean;
    pageNumber?: number;
    photoUrl: string;
    caption: string;
    mood: string;
    likes: number;
    trembles?: number;
    commentCount: number;
    createdAt: string;
  };
  user: {
    id: string;
    name: string;
    username: string;
    profilePhoto?: string;
  };
  hasLiked: boolean;
  hasTrembled: boolean;
}

interface FeedProps {
  currentUserName: string;
  currentUserPhoto: string;
}

export function Feed({ currentUserName: _cn, currentUserPhoto: _cp }: FeedProps) {
  const [posts, setPosts] = useState<GlimpsePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeComments, setActiveComments] = useState<string | null>(null);
  const [commentsByGlimpse, setCommentsByGlimpse] = useState<Record<string, any[]>>({});
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [tornUsers, setTornUsers] = useState<Record<string, boolean>>({});
  const [flipCount, setFlipCount] = useState(0);
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const flipStackRef = useRef(new UndoStack<GlimpsePost>(50));

  useEffect(() => {
    loadGlimpses();
  }, []);

  const loadGlimpses = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.glimpses.getFeed(30);
      if (response.success && response.data) {
        setPosts(response.data);
        flipStackRef.current.clear();
        setFlipCount(0);
      } else {
        setError(response.error || 'Failed to load pages');
      }
    } catch (err) {
      console.error('Failed to load glimpses:', err);
      setError('Failed to load public pages.');
    } finally {
      setLoading(false);
    }
  };

  const handleLike = async (glimpseId: string) => {
    const idx = posts.findIndex((p) => p.glimpse.id === glimpseId);
    if (idx === -1) return;
    const post = posts[idx];
    const nextLiked = !post.hasLiked;

    setPosts((prev) =>
      prev.map((p, i) =>
        i === idx
          ? { ...p, hasLiked: nextLiked, glimpse: { ...p.glimpse, likes: p.glimpse.likes + (nextLiked ? 1 : -1) } }
          : p
      )
    );

    try {
      await api.glimpses.like(glimpseId);
    } catch {
      setPosts((prev) =>
        prev.map((p, i) => (i === idx ? { ...p, hasLiked: post.hasLiked, glimpse: post.glimpse } : p))
      );
    }
  };

  const handleTremble = async (glimpseId: string) => {
    const idx = posts.findIndex((p) => p.glimpse.id === glimpseId);
    if (idx === -1) return;
    const post = posts[idx];
    const nextTrembled = !post.hasTrembled;

    setPosts((prev) =>
      prev.map((p, i) =>
        i === idx
          ? {
              ...p,
              hasTrembled: nextTrembled,
              glimpse: { ...p.glimpse, trembles: (p.glimpse.trembles || 0) + (nextTrembled ? 1 : -1) },
            }
          : p
      )
    );

    try {
      const res: any = await api.glimpses.tremble(glimpseId);
      if (res.success && typeof res.trembles === 'number') {
        setPosts((prev) =>
          prev.map((p) => (p.glimpse.id === glimpseId ? { ...p, glimpse: { ...p.glimpse, trembles: res.trembles } } : p))
        );
      }
    } catch {
      setPosts((prev) =>
        prev.map((p, i) => (i === idx ? { ...p, hasTrembled: post.hasTrembled, glimpse: post.glimpse } : p))
      );
    }
  };

  // Tear the page -> sends a real friend/match request!
  const handleTearPage = async (post: GlimpsePost) => {
    const targetUserId = post.user.id || post.glimpse.userId;
    if (!targetUserId || tornUsers[targetUserId]) return;
    setTornUsers((prev) => ({ ...prev, [targetUserId]: true }));
    try {
      await api.matches.like(targetUserId);
    } catch {
      setTornUsers((prev) => ({ ...prev, [targetUserId]: false }));
    }
  };

  // Flip the page -> skip to next page (push onto Undo Stack!)
  const handleFlipPage = (post: GlimpsePost) => {
    flipStackRef.current.push(post);
    setFlipCount(flipStackRef.current.size);
    setPosts((prev) => prev.filter((p) => p.glimpse.id !== post.glimpse.id));
  };

  // Undo last flip
  const handleUndoFlip = () => {
    const restored = flipStackRef.current.pop();
    if (!restored) return;
    setFlipCount(flipStackRef.current.size);
    setPosts((prev) => [restored, ...prev]);
  };

  const toggleComments = async (glimpseId: string) => {
    if (activeComments === glimpseId) {
      setActiveComments(null);
      return;
    }
    setActiveComments(glimpseId);
    setCommentText('');
    try {
      const res = await api.glimpses.getComments(glimpseId);
      if (res.success && Array.isArray(res.data)) {
        setCommentsByGlimpse((prev) => ({ ...prev, [glimpseId]: res.data! }));
      }
    } catch (err) {
      console.error('Failed to load comments:', err);
    }
  };

  const handleSubmitComment = async (glimpseId: string) => {
    const text = commentText.trim();
    if (!text || postingComment) return;
    setPostingComment(true);
    try {
      const res: any = await api.glimpses.comment(glimpseId, text);
      if (res.success && res.data) {
        setCommentsByGlimpse((prev) => ({
          ...prev,
          [glimpseId]: [...(prev[glimpseId] || []), res.data],
        }));
        setPosts((prev) =>
          prev.map((p) =>
            p.glimpse.id === glimpseId
              ? { ...p, glimpse: { ...p.glimpse, commentCount: res.commentCount ?? (p.glimpse.commentCount || 0) + 1 } }
              : p
          )
        );
        setCommentText('');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '';
    const diff = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  if (loading) {
    return (
      <div className="h-full bg-[#FBF6EE] flex items-center justify-center">
        <div className="text-center">
          <Loader className="animate-spin mx-auto mb-3 text-amber-700" size={36} />
          <p className="text-stone-600 font-serif">Opening public pages...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-[#FBF6EE]">
      {/* Public Books Viewer Modal */}
      {viewingUserId && (
        <PublicBooksModal userId={viewingUserId} onClose={() => setViewingUserId(null)} />
      )}

      {/* Editorial Header */}
      <div className="sticky top-0 bg-[#FFFDF8]/90 backdrop-blur-md border-b border-amber-200/70 z-20">
        <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-serif font-bold text-stone-900 tracking-tight flex items-center gap-2">
              <BookOpen size={22} className="text-amber-700" />
              Glimpses
            </h1>
            <p className="text-[11px] text-stone-500">Tap any page to open their public books</p>
          </div>
          <div className="flex items-center gap-2">
            {flipCount > 0 && (
              <button
                onClick={handleUndoFlip}
                className="px-3 py-1.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold flex items-center gap-1 hover:bg-amber-200 transition-colors"
                title="Undo last flipped page"
              >
                <RotateCcw size={13} />
                Undo ({flipCount})
              </button>
            )}
            <button
              onClick={loadGlimpses}
              className="p-2 rounded-full hover:bg-amber-100 text-stone-600"
              title="Refresh pages"
            >
              <RefreshCw size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="max-w-2xl mx-auto p-6 text-center">
          <p className="text-red-600 mb-3 text-sm">{error}</p>
          <button
            onClick={loadGlimpses}
            className="px-5 py-2 rounded-full bg-amber-700 text-white text-sm font-medium"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Empty State */}
      {!error && posts.length === 0 && (
        <div className="max-w-2xl mx-auto p-12 text-center">
          <BookOpen className="mx-auto mb-3 text-amber-400" size={44} />
          <h2 className="font-serif text-xl font-bold text-stone-800 mb-1">You reached the last page</h2>
          <p className="text-sm text-stone-500 mb-5">Tap + below to write a new Daily Page or Special Moment.</p>
          <button
            onClick={loadGlimpses}
            className="px-5 py-2.5 rounded-full bg-stone-900 text-white text-sm font-medium"
          >
            Reload Pages
          </button>
        </div>
      )}

      {/* Tactile Book Pages Stack */}
      <div className="max-w-2xl mx-auto px-3 sm:px-4 py-5 pb-28 space-y-6">
        <AnimatePresence>
          {posts.map((post) => {
            const imgs =
              post.glimpse.collagePhotos && post.glimpse.collagePhotos.length > 0
                ? post.glimpse.collagePhotos
                : post.glimpse.photoUrl
                ? [post.glimpse.photoUrl]
                : [];
            const isDaily = post.glimpse.pageType === 'daily';
            const authorId = post.user.id || post.glimpse.userId;
            const isTorn = Boolean(tornUsers[authorId]);

            return (
              <motion.article
                key={post.glimpse.id}
                layout
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -240, rotate: -6 }}
                transition={{ duration: 0.25 }}
                className="relative bg-[#FFFDF8] rounded-3xl border border-amber-200/90 shadow-[0_8px_28px_rgba(120,80,30,0.09)] overflow-hidden"
              >
                {/* Book spine accent */}
                <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-amber-500 via-orange-400 to-rose-400" />

                {/* Page Header (click author to open Frontpage & Public Books) */}
                <div className="pl-5 pr-4 py-3.5 flex items-center gap-3 border-b border-amber-100/90">
                  <button
                    onClick={() => setViewingUserId(authorId)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left group"
                  >
                    <img
                      src={post.user.profilePhoto || `https://i.pravatar.cc/150?u=${authorId}`}
                      alt={post.user.name}
                      className="w-10 h-10 rounded-xl object-cover border border-amber-200"
                    />
                    <div className="min-w-0">
                      <p className="font-serif font-bold text-stone-900 group-hover:text-amber-700 transition-colors truncate">
                        {post.user.name || post.user.username || 'User'}
                      </p>
                      <p className="text-[11px] text-stone-500 truncate">
                        {post.user.username ? `@${post.user.username}` : ''}
                        {post.user.username ? ' · ' : ''}
                        {formatTime(post.glimpse.createdAt)}
                      </p>
                    </div>
                  </button>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wide flex items-center gap-1 ${
                      isDaily
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {isDaily ? <BookOpen size={11} /> : <Sparkles size={11} />}
                    {isDaily ? 'Daily Page' : 'Moment'} · #{post.glimpse.pageNumber || 1}
                  </span>
                </div>

                {/* Clickable Collage / Photo Area -> Opens Author's Public Books */}
                <button
                  type="button"
                  onClick={() => setViewingUserId(authorId)}
                  className="block w-full text-left pl-1.5"
                  title="Tap to view their public books"
                >
                  <div
                    className={`grid gap-1 p-2 bg-stone-50/70 ${
                      imgs.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                    }`}
                  >
                    {imgs.map((src, i) => (
                      <div
                        key={src + i}
                        className={`overflow-hidden rounded-xl ${
                          imgs.length === 3 && i === 0
                            ? 'col-span-2 aspect-[16/9]'
                            : imgs.length === 1
                            ? 'aspect-[4/5]'
                            : 'aspect-square'
                        }`}
                      >
                        <img
                          src={src}
                          alt="Glimpse page"
                          className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                        />
                      </div>
                    ))}
                  </div>
                </button>

                {/* Daily Q&A Reflections + Story Note */}
                <div className="pl-5 pr-4 pt-3 pb-2 space-y-2.5">
                  {post.glimpse.answers && post.glimpse.answers.length > 0 && (
                    <div className="bg-amber-50/80 border border-amber-200/60 rounded-2xl p-3 space-y-1.5">
                      {post.glimpse.answers.map((qa, i) => (
                        <div key={i} className="text-xs leading-relaxed">
                          <span className="font-semibold text-amber-900">{qa.question}</span>{' '}
                          <span className="text-stone-700 font-serif italic">“{qa.answer}”</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {post.glimpse.caption && (
                    <p className="text-sm text-stone-800 font-serif leading-relaxed">
                      <span className="font-sans font-semibold text-stone-900 mr-1.5">
                        {post.user.name || post.user.username}
                      </span>
                      {post.glimpse.caption}
                      {post.glimpse.mood && (
                        <span className="ml-2 text-xs font-sans text-amber-700/80">#{post.glimpse.mood}</span>
                      )}
                    </p>
                  )}
                </div>

                {/* Tactile Action Bar: Tear (Friend Req) · Flip (Skip) · Like · Tremble · Comment */}
                <div className="pl-5 pr-4 py-3 border-t border-amber-100/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-3.5">
                      <button
                        onClick={() => handleLike(post.glimpse.id)}
                        className="flex items-center gap-1 hover:scale-110 transition-transform"
                        title="Like"
                      >
                        <Heart
                          size={21}
                          className={post.hasLiked ? 'text-rose-500 fill-rose-500' : 'text-stone-700'}
                        />
                        <span className="text-xs font-medium text-stone-600">{post.glimpse.likes || 0}</span>
                      </button>

                      <button
                        onClick={() => toggleComments(post.glimpse.id)}
                        className="flex items-center gap-1 hover:scale-110 transition-transform"
                        title="Comments"
                      >
                        <MessageCircle
                          size={21}
                          className={activeComments === post.glimpse.id ? 'text-amber-700' : 'text-stone-700'}
                        />
                        <span className="text-xs font-medium text-stone-600">{post.glimpse.commentCount || 0}</span>
                      </button>

                      <button
                        onClick={() => handleTremble(post.glimpse.id)}
                        className={`flex items-center gap-1 hover:scale-110 transition-transform ${
                          post.hasTrembled ? 'text-amber-600' : 'text-stone-700'
                        }`}
                        title="Tremble"
                      >
                        <span className="text-base">✨</span>
                        <span className="text-xs font-medium text-stone-600">{post.glimpse.trembles || 0}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleTearPage(post)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all ${
                          isTorn
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-600 text-white hover:bg-amber-700'
                        }`}
                        title="Tear page to send a friend request"
                      >
                        {isTorn ? <Check size={13} /> : <Scissors size={13} />}
                        {isTorn ? 'Sent' : 'Tear Page'}
                      </button>

                      <button
                        onClick={() => handleFlipPage(post)}
                        className="px-3 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                        title="Flip page to skip"
                      >
                        Flip
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Comments Drawer */}
                  {activeComments === post.glimpse.id && (
                    <div className="pt-2 border-t border-amber-100 space-y-2">
                      <div className="max-h-48 overflow-y-auto space-y-2">
                        {(commentsByGlimpse[post.glimpse.id] || []).length === 0 ? (
                          <p className="text-xs text-stone-400">No notes on this page yet — write the first!</p>
                        ) : (
                          (commentsByGlimpse[post.glimpse.id] || []).map((c: any) => (
                            <div key={c.id} className="flex items-start gap-2 text-sm">
                              <img
                                src={c.user?.profilePhoto || `https://i.pravatar.cc/150?u=${c.user?.id}`}
                                alt={c.user?.name || 'User'}
                                className="w-6 h-6 rounded-full object-cover mt-0.5 flex-shrink-0"
                              />
                              <div className="flex-1 bg-amber-50/70 rounded-xl px-3 py-1.5">
                                <span className="font-semibold text-stone-900 mr-1.5">
                                  {c.user?.name || c.user?.username}
                                </span>
                                <span className="text-stone-700">{c.content}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSubmitComment(post.glimpse.id);
                        }}
                        className="flex items-center gap-2 pt-1"
                      >
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          placeholder="Leave a note on this page..."
                          className="flex-1 px-3 py-2 rounded-full bg-stone-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button
                          type="submit"
                          disabled={!commentText.trim() || postingComment}
                          className="px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-semibold disabled:opacity-40"
                        >
                          {postingComment ? '...' : 'Post'}
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
