import { useState, useEffect, useRef } from 'react';
import {
  Bookmark,
  MessageSquare,
  RotateCcw,
  BookOpen,
  Scissors,
  Loader,
  RefreshCw,
  X,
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

type AnimState = 'idle' | 'flipping' | 'unflipping' | 'tearing' | 'folding' | 'flying';

export function Feed({ currentUserName: _cn, currentUserPhoto: _cp }: FeedProps) {
  const [pages, setPages] = useState<GlimpsePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [animState, setAnimState] = useState<AnimState>('idle');
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);

  // Notes (comments) sheet
  const [notesOpen, setNotesOpen] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const historyRef = useRef(new UndoStack<GlimpsePost>(60));
  const swipeStartXRef = useRef<number | null>(null);
  const swipeMovedRef = useRef(false);
  const [swipeOffset, setSwipeOffset] = useState(0);

  useEffect(() => {
    loadPages();
  }, []);

  const loadPages = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.glimpses.getFeed(30);
      if (res.success && Array.isArray(res.data)) {
        setPages(res.data);
        historyRef.current.clear();
        setUndoCount(0);
      } else {
        setError(res.error || 'Could not load pages');
      }
    } catch {
      setError('Could not load pages');
    } finally {
      setLoading(false);
    }
  };

  const current = pages[0] || null;
  const nextPage = pages[1] || null;

  // Real 3D page turn (skip current page)
  const handleTurnPage = () => {
    if (!current || animState !== 'idle') return;
    setNotesOpen(false);
    setSwipeOffset(0);
    setAnimState('flipping');
    setTimeout(() => {
      historyRef.current.push(current);
      setUndoCount(historyRef.current.size);
      setPages((prev) => prev.slice(1));
      setAnimState('idle');
    }, 520);
  };

  // Turn page back (Undo Stack pop with reverse 3D flip)
  const handleUndoTurn = () => {
    if (animState !== 'idle' || historyRef.current.isEmpty) return;
    const prevPage = historyRef.current.pop();
    if (!prevPage) return;
    setNotesOpen(false);
    setSwipeOffset(0);
    setUndoCount(historyRef.current.size);
    setPages((prev) => [prevPage, ...prev]);
    setAnimState('unflipping');
    setTimeout(() => setAnimState('idle'), 460);
  };

  // Swipe gestures on the physical sheet (left = turn next, right = turn back)
  const onPagePointerDown = (e: React.PointerEvent) => {
    if (animState !== 'idle') return;
    swipeStartXRef.current = e.clientX;
    swipeMovedRef.current = false;
  };

  const onPagePointerMove = (e: React.PointerEvent) => {
    if (swipeStartXRef.current === null || animState !== 'idle') return;
    const dx = e.clientX - swipeStartXRef.current;
    if (Math.abs(dx) > 10) swipeMovedRef.current = true;
    if (dx > 0 && undoCount === 0) {
      setSwipeOffset(dx * 0.18);
    } else {
      setSwipeOffset(dx);
    }
  };

  const onPagePointerUp = () => {
    if (swipeStartXRef.current === null) return;
    const dx = swipeOffset;
    swipeStartXRef.current = null;
    if (dx < -55) {
      handleTurnPage();
    } else if (dx > 55 && undoCount > 0) {
      handleUndoTurn();
    } else {
      setSwipeOffset(0);
    }
  };

  // Keep (bookmark / like the page in Postgres)
  const handleKeep = async () => {
    if (!current) return;
    const nextLiked = !current.hasLiked;
    setPages((prev) =>
      prev.map((p, i) =>
        i === 0
          ? { ...p, hasLiked: nextLiked, glimpse: { ...p.glimpse, likes: Math.max(0, p.glimpse.likes + (nextLiked ? 1 : -1)) } }
          : p
      )
    );
    try {
      await api.glimpses.like(current.glimpse.id);
    } catch {
      setPages((prev) =>
        prev.map((p, i) => (i === 0 ? { ...p, hasLiked: current.hasLiked, glimpse: current.glimpse } : p))
      );
    }
  };

  // Tear the page -> fold into paper plane -> throw friend request!
  const handleTearAndThrow = () => {
    if (!current || animState !== 'idle') return;
    setNotesOpen(false);
    const targetUserId = current.user.id || current.glimpse.userId;
    const targetName = current.user.name || current.user.username || 'User';

    // Stage 1: tear perforation
    setAnimState('tearing');
    // Fire real friend/match request immediately
    api.matches.like(targetUserId).catch(() => {});

    // Stage 2: fold into paper plane
    setTimeout(() => setAnimState('folding'), 360);

    // Stage 3: throw across the screen
    setTimeout(() => setAnimState('flying'), 740);

    // Complete: reveal next page beneath + show subtle confirmation
    setTimeout(() => {
      historyRef.current.push(current);
      setUndoCount(historyRef.current.size);
      setPages((prev) => prev.slice(1));
      setAnimState('idle');
      setSentNotice(`Paper plane sent to ${targetName}`);
      setTimeout(() => setSentNotice(null), 2200);
    }, 1450);
  };

  const openNotes = async () => {
    if (!current) return;
    setNotesOpen(true);
    setCommentText('');
    try {
      const res = await api.glimpses.getComments(current.glimpse.id);
      if (res.success && Array.isArray(res.data)) setComments(res.data);
      else setComments([]);
    } catch {
      setComments([]);
    }
  };

  const submitNote = async () => {
    if (!current || !commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const res: any = await api.glimpses.comment(current.glimpse.id, commentText.trim());
      if (res.success && res.data) {
        setComments((prev) => [...prev, res.data]);
        setPages((prev) =>
          prev.map((p, i) =>
            i === 0 ? { ...p, glimpse: { ...p.glimpse, commentCount: res.commentCount ?? (p.glimpse.commentCount || 0) + 1 } } : p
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
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const renderPhotos = (post: GlimpsePost) => {
    const imgs =
      post.glimpse.collagePhotos && post.glimpse.collagePhotos.length > 0
        ? post.glimpse.collagePhotos
        : post.glimpse.photoUrl
        ? [post.glimpse.photoUrl]
        : [];
    if (imgs.length === 0) return null;
    if (imgs.length === 1) {
      return (
        <div className="w-full h-full bg-[#F1EDE4] overflow-hidden flex items-center justify-center">
          <img src={imgs[0]} alt="Page photograph" draggable={false} className="w-full h-full object-contain" />
        </div>
      );
    }
    return (
      <div className="w-full h-full grid grid-cols-2 gap-[2px] bg-[#DED9CF]">
        {imgs.slice(0, 4).map((src, i) => (
          <div
            key={src + i}
            className={`overflow-hidden bg-[#ECE8E0] ${imgs.length === 3 && i === 0 ? 'col-span-2' : ''}`}
          >
            <img src={src} alt={`Photograph ${i + 1}`} className="w-full h-full object-cover" />
          </div>
        ))}
      </div>
    );
  };

  const renderSheet = (post: GlimpsePost, interactive: boolean) => {
    const authorId = post.user.id || post.glimpse.userId;
    const isDaily = post.glimpse.pageType === 'daily';
    return (
      <div className="relative w-full h-full bg-[#FAF8F4] border border-[#DDD7CB] rounded-r-lg rounded-l-[2px] shadow-[0_14px_40px_rgba(26,25,24,0.14),inset_12px_0_18px_-14px_rgba(26,25,24,0.22)] flex flex-col overflow-hidden select-none">
        {/* Physical Bookmark Ribbon Drop when Kept */}
        <AnimatePresence>
          {interactive && post.hasLiked && (
            <motion.div
              initial={{ y: -64 }}
              animate={{ y: 0 }}
              exit={{ y: -64 }}
              transition={{ type: 'spring', stiffness: 380, damping: 24 }}
              className="absolute top-0 right-5 z-20 pointer-events-none"
            >
              <svg width="22" height="44" viewBox="0 0 22 44" className="drop-shadow-md">
                <polygon points="0,0 22,0 22,44 11,34 0,44" fill="#1A1918" />
              </svg>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Fine Editorial Top Rule / Folio Header */}
        <div className="px-4 py-3 border-b border-[#E6E1D7] flex items-center justify-between gap-3 bg-[#FAF8F4]">
          <button
            type="button"
            disabled={!interactive}
            onClick={() => {
            if (interactive && !swipeMovedRef.current) setViewingUserId(authorId);
          }}
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <img
              src={post.user.profilePhoto || `https://i.pravatar.cc/150?u=${authorId}`}
              alt={post.user.name}
              className="w-8 h-8 rounded-full object-cover border border-[#D4CEC2] grayscale-[15%] group-hover:grayscale-0 transition"
            />
            <div className="min-w-0">
              <p className="text-[13px] font-serif text-[#1A1918] leading-tight truncate group-hover:underline">
                {post.user.name || post.user.username || 'Unknown'}
              </p>
              <p className="text-[10px] uppercase tracking-[0.12em] text-[#787268] truncate">
                {post.user.username ? `@${post.user.username}` : ''}
                {post.user.username && formatDate(post.glimpse.createdAt) ? ' — ' : ''}
                {formatDate(post.glimpse.createdAt)}
              </p>
            </div>
          </button>

          <div className="text-right flex-shrink-0">
            <span className="block text-[9px] uppercase tracking-[0.16em] text-[#787268]">
              {isDaily ? 'Daily Page' : 'Moment'}
            </span>
            <span className="block text-[11px] font-serif text-[#1A1918]">
              p. {String(post.glimpse.pageNumber || 1).padStart(2, '0')}
            </span>
          </div>
        </div>

        {/* Photograph / Collage (tap to open their Public Books) */}
        <button
          type="button"
          disabled={!interactive}
          onClick={() => {
            if (interactive && !swipeMovedRef.current) setViewingUserId(authorId);
          }}
          className="relative flex-1 min-h-0 w-full overflow-hidden border-b border-[#E6E1D7] group"
          title="Open their public books"
        >
          {renderPhotos(post)}
          {interactive && (
            <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 bg-[#1A1918]/75 text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
              <BookOpen size={11} />
              View Books
            </span>
          )}
        </button>

        {/* Handwritten-Style Journal Notes & Caption */}
        <div className="px-4 py-3 bg-[#FAF8F4] space-y-2 max-h-[34%] overflow-y-auto">
          {post.glimpse.answers && post.glimpse.answers.length > 0 && (
            <div className="space-y-1 pb-2 border-b border-[#E6E1D7]">
              {post.glimpse.answers.slice(0, 3).map((qa, i) => (
                <p key={i} className="text-[11px] leading-snug text-[#4E4A44]">
                  <span className="uppercase tracking-[0.06em] text-[9px] text-[#8B8478] mr-1.5">
                    {qa.question}
                  </span>
                  <span className="font-serif italic text-[#1A1918]">{qa.answer}</span>
                </p>
              ))}
            </div>
          )}

          <div className="flex items-end justify-between gap-3">
            <p className="text-[13px] font-serif text-[#1A1918] leading-snug line-clamp-2">
              {post.glimpse.caption || 'Untitled page.'}
            </p>
            {post.glimpse.mood && (
              <span className="text-[9px] uppercase tracking-[0.14em] text-[#787268] flex-shrink-0">
                {post.glimpse.mood}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="h-full bg-[#F1EDE4] flex items-center justify-center">
        <div className="text-center">
          <Loader className="animate-spin mx-auto mb-3 text-[#1A1918]" size={24} />
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6A63]">Binding pages</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full bg-[#F1EDE4] flex flex-col overflow-hidden relative">
      {/* Public Books Modal */}
      {viewingUserId && (
        <PublicBooksModal userId={viewingUserId} onClose={() => setViewingUserId(null)} />
      )}

      {/* Subtle Sent Confirmation */}
      <AnimatePresence>
        {sentNotice && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[140] px-4 py-2 bg-[#1A1918] text-[#FAF8F4] text-[11px] uppercase tracking-[0.14em] shadow-lg"
          >
            {sentNotice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimal Masthead */}
      <header className="shrink-0 px-5 pt-4 pb-2 flex items-center justify-between max-w-md w-full mx-auto">
        <div>
          <h1 className="font-serif text-[22px] text-[#1A1918] leading-none tracking-tight">
            Pages
          </h1>
          <p className="text-[9px] uppercase tracking-[0.18em] text-[#787268] mt-1">
            {pages.length} {pages.length === 1 ? 'sheet' : 'sheets'} in stack
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleUndoTurn}
            disabled={undoCount === 0 || animState !== 'idle'}
            title="Turn back to previous page"
            className="h-8 px-2.5 border border-[#CFC9BC] text-[#1A1918] text-[10px] uppercase tracking-[0.12em] flex items-center gap-1 disabled:opacity-30 hover:bg-[#E7E2D7] transition-colors"
          >
            <RotateCcw size={12} />
            Back{undoCount > 0 ? ` (${undoCount})` : ''}
          </button>
          <button
            onClick={loadPages}
            title="Reload stack"
            className="h-8 w-8 border border-[#CFC9BC] text-[#1A1918] flex items-center justify-center hover:bg-[#E7E2D7] transition-colors"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </header>

      {/* Physical Book Stage with 3D Perspective */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-5 pb-28">
        {error ? (
          <div className="text-center">
            <p className="text-sm font-serif text-[#1A1918] mb-3">{error}</p>
            <button
              onClick={loadPages}
              className="px-4 py-2 bg-[#1A1918] text-[#FAF8F4] text-[11px] uppercase tracking-[0.14em]"
            >
              Retry
            </button>
          </div>
        ) : !current ? (
          <div className="text-center max-w-xs border border-[#CFC9BC] bg-[#FAF8F4] p-8 shadow-sm">
            <BookOpen size={28} className="mx-auto mb-3 text-[#787268]" strokeWidth={1.5} />
            <h2 className="font-serif text-xl text-[#1A1918] mb-1">End of stack</h2>
            <p className="text-xs text-[#6E6A63] mb-5 leading-relaxed">
              You have turned through every public page. Reload or write a new page with the plus button below.
            </p>
            <div className="flex justify-center gap-2">
              {undoCount > 0 && (
                <button
                  onClick={handleUndoTurn}
                  className="px-4 py-2 border border-[#1A1918] text-[#1A1918] text-[10px] uppercase tracking-[0.14em]"
                >
                  Previous Page
                </button>
              )}
              <button
                onClick={loadPages}
                className="px-4 py-2 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em]"
              >
                Reload
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-[390px] flex flex-col items-center gap-3.5 h-full max-h-[600px]">
            {/* 3D Page Container — swipe left/right to turn pages */}
            <div
              className="relative w-full flex-1 min-h-0 touch-pan-y cursor-grab active:cursor-grabbing"
              style={{ perspective: '1800px' }}
              onPointerDown={onPagePointerDown}
              onPointerMove={onPagePointerMove}
              onPointerUp={onPagePointerUp}
              onPointerCancel={onPagePointerUp}
            >
              {/* Physical stacked paper edges behind the book */}
              <div className="absolute inset-0 translate-x-[7px] translate-y-[7px] bg-[#E5DFD3] border border-[#D1CABD] rounded-r-lg pointer-events-none" />
              <div className="absolute inset-0 translate-x-[3.5px] translate-y-[3.5px] bg-[#EFEBE2] border border-[#D8D1C4] rounded-r-lg pointer-events-none" />

              {/* Next Page revealed beneath during flip/tear */}
              {nextPage && (
                <div className="absolute inset-0 pointer-events-none">
                  {renderSheet(nextPage, false)}
                </div>
              )}

              {/* Active Physical Page with Real 3D Flip & Tear */}
              <AnimatePresence mode="sync">
                {animState !== 'folding' && animState !== 'flying' && (
                  <motion.div
                    key={current.glimpse.id}
                    className="absolute inset-0"
                    style={{
                      transformOrigin: 'left center',
                      transformStyle: 'preserve-3d',
                    }}
                    initial={
                      animState === 'unflipping'
                        ? { rotateY: -105, opacity: 0.7 }
                        : { rotateY: 0, opacity: 1 }
                    }
                    animate={
                      animState === 'flipping'
                        ? {
                            rotateY: -115,
                            x: -24,
                            scale: 0.96,
                            opacity: 0,
                          }
                        : animState === 'tearing'
                        ? {
                            y: -14,
                            rotate: -3.5,
                            scale: 0.93,
                            opacity: 0.92,
                          }
                        : {
                            rotateY: Math.max(-28, Math.min(28, swipeOffset * 0.14)),
                            x: swipeOffset * 0.22,
                            y: 0,
                            rotate: 0,
                            scale: 1,
                            opacity: 1,
                          }
                    }
                    transition={
                      animState === 'flipping'
                        ? { duration: 0.52, ease: [0.42, 0, 0.2, 1] }
                        : animState === 'unflipping'
                        ? { duration: 0.44, ease: [0.22, 1, 0.36, 1] }
                        : animState === 'tearing'
                        ? { duration: 0.34, ease: 'easeOut' }
                        : swipeStartXRef.current !== null
                        ? { duration: 0 }
                        : { duration: 0.28 }
                    }
                  >
                    {renderSheet(current, true)}

                    {/* Dynamic page-curl shadow while turning */}
                    {animState === 'flipping' && (
                      <div className="absolute inset-0 bg-gradient-to-l from-black/25 via-black/5 to-transparent rounded-r-lg pointer-events-none" />
                    )}

                    {/* Jagged Perforation Line during Tear Stage */}
                    {animState === 'tearing' && (
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.28 }}
                        style={{ transformOrigin: 'left center' }}
                        className="absolute inset-x-0 bottom-[26%] border-t-2 border-dashed border-[#1A1918] pointer-events-none"
                      />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Paper Airplane Fold + Flight Animation (when tearing to send a friend request) */}
              {(animState === 'folding' || animState === 'flying') && (
                <>
                  {/* Dashed flight trail */}
                  {animState === 'flying' && (
                    <svg
                      viewBox="0 0 360 440"
                      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                    >
                      <motion.path
                        d="M 180 260 Q 250 180 390 -40"
                        fill="none"
                        stroke="#787268"
                        strokeWidth="1.5"
                        strokeDasharray="6 6"
                        initial={{ pathLength: 0, opacity: 0.8 }}
                        animate={{ pathLength: 1, opacity: 0 }}
                        transition={{ duration: 0.7, ease: 'easeOut' }}
                      />
                    </svg>
                  )}

                  <motion.div
                    className="absolute inset-0 flex items-center justify-center pointer-events-none"
                    initial={{ scale: 1.5, rotate: -10, opacity: 0.4 }}
                    animate={
                      animState === 'folding'
                        ? { scale: 1, rotate: -8, x: 0, y: 0, opacity: 1 }
                        : { scale: 0.45, rotate: -34, x: 260, y: -320, opacity: 0 }
                    }
                    transition={
                      animState === 'folding'
                        ? { duration: 0.36, ease: [0.22, 1, 0.36, 1] }
                        : { duration: 0.68, ease: [0.4, 0, 0.2, 1] }
                    }
                  >
                    <svg width="160" height="120" viewBox="0 0 160 120" className="drop-shadow-xl">
                      {/* Paper airplane crafted from the torn archival sheet */}
                      <polygon points="8,58 152,14 96,74" fill="#FAF8F4" stroke="#1A1918" strokeWidth="1.8" strokeLinejoin="round" />
                      <polygon points="96,74 152,14 76,108" fill="#E8E3D8" stroke="#1A1918" strokeWidth="1.8" strokeLinejoin="round" />
                      <polygon points="76,108 96,74 114,88" fill="#D5CFC2" stroke="#1A1918" strokeWidth="1.5" strokeLinejoin="round" />
                      <line x1="8" y1="58" x2="152" y2="14" stroke="#1A1918" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                    </svg>
                  </motion.div>
                </>
              )}
            </div>

            {/* Clean Monochrome Editorial Action Bar */}
            <div className="shrink-0 w-full flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <motion.button
                  whileTap={{ scale: 0.92, y: 2 }}
                  onClick={handleKeep}
                  title="Keep (save page)"
                  className={`h-10 px-3 border text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 transition-colors ${
                    current.hasLiked
                      ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4]'
                      : 'bg-[#FAF8F4] border-[#CFC9BC] text-[#1A1918] hover:bg-[#E7E2D7]'
                  }`}
                >
                  <Bookmark size={14} fill={current.hasLiked ? 'currentColor' : 'none'} />
                  {current.hasLiked ? 'Kept' : 'Keep'}
                </motion.button>

                <button
                  onClick={openNotes}
                  title="Page notes (comments)"
                  className="h-10 px-3 border border-[#CFC9BC] bg-[#FAF8F4] text-[#1A1918] text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 hover:bg-[#E7E2D7] transition-colors"
                >
                  <MessageSquare size={14} />
                  {current.glimpse.commentCount || 0}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <motion.button
                  whileTap={{ scale: 0.93, rotate: -3 }}
                  onClick={handleTearAndThrow}
                  disabled={animState !== 'idle'}
                  title="Tear page and throw as a paper plane friend request"
                  className="h-10 px-4 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 hover:bg-[#33312E] disabled:opacity-40 transition-colors"
                >
                  <Scissors size={14} />
                  Tear & Send
                </motion.button>
              </div>
            </div>

            <p className="text-[9px] uppercase tracking-[0.18em] text-[#8B8478] text-center -mt-1.5">
              Swipe page left to turn{undoCount > 0 ? ' · right to go back' : ''}
            </p>
          </div>
        )}
      </main>

      {/* Editorial Margin Notes (Comments) Drawer */}
      <AnimatePresence>
        {notesOpen && current && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[180] bg-black/45 flex items-end justify-center"
            onClick={() => setNotesOpen(false)}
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
                <button onClick={() => setNotesOpen(false)} className="p-1 text-[#6E6A63] hover:text-[#1A1918]">
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-3">
                {comments.length === 0 ? (
                  <p className="text-xs italic font-serif text-[#787268] text-center py-6">
                    No margin notes on this page yet.
                  </p>
                ) : (
                  comments.map((c: any) => (
                    <div key={c.id} className="pb-2.5 border-b border-[#EBE6DC] last:border-0">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#787268] mb-0.5">
                        {c.user?.name || c.user?.username || 'Reader'}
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
                  placeholder="Write a margin note..."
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
