import { useState, useEffect } from 'react';
import {
  Activity,
  Radio,
  MessageSquare,
  BookOpen,
  Loader,
  RefreshCw,
  X,
  Inbox,
  Check,
  Send,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import api from '../../services/api';
import { PublicBooksModal } from './PublicBooksModal';

interface PartnerPageItem {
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

interface IncomingPlane {
  matchId: string;
  createdAt: string;
  user: {
    id: string;
    username?: string;
    name: string;
    profile_photo?: string | null;
    photos?: any[];
    age?: number;
    bio?: string;
  };
}

interface PartnerSummary {
  matchId: string;
  matchedAt: string;
  user: {
    id: string;
    username?: string;
    full_name?: string;
    name?: string;
    profile_photo?: string | null;
    age?: number;
  };
}

interface DiscoveryProps {
  onLike?: (profile: any) => void;
  onPass?: (profile: any) => void;
  onSuperLike?: (profile: any) => void;
  onUndo?: (profile: any, action: 'like' | 'pass' | 'superlike') => void;
}

export function Discovery(_props: DiscoveryProps) {
  const [items, setItems] = useState<PartnerPageItem[]>([]);
  const [partnerCount, setPartnerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [resonatingId, setResonatingId] = useState<string | null>(null);

  // Paper Plane Bin (incoming partner requests + partner library directory + ISBN finder)
  const [binOpen, setBinOpen] = useState(false);
  const [incomingPlanes, setIncomingPlanes] = useState<IncomingPlane[]>([]);
  const [partners, setPartners] = useState<PartnerSummary[]>([]);
  const [isbnQuery, setIsbnQuery] = useState('');
  const [isbnError, setIsbnError] = useState('');
  const [isbnSearching, setIsbnSearching] = useState(false);

  // Margin notes (comments) drawer
  const [activeNotePage, setActiveNotePage] = useState<PartnerPageItem | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  useEffect(() => {
    loadAll();
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        if (!document.hidden) loadBinData();
      }, 15000);
    };
    const onVisibility = () => {
      if (!document.hidden) {
        loadBinData();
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
  }, []);

  const loadBinData = async () => {
    try {
      const [incRes, matchRes] = await Promise.all([
        api.matches.getIncoming(),
        api.matches.getMatches(),
      ]);
      if (incRes.success && Array.isArray(incRes.data)) {
        setIncomingPlanes(incRes.data);
      }
      if (matchRes.success && Array.isArray(matchRes.data)) {
        setPartners(matchRes.data as any);
        setPartnerCount(matchRes.data.length);
      }
    } catch {
      // ignore transient polling error
    }
  };

  const loadAll = async () => {
    try {
      setLoading(true);
      const [feedRes] = await Promise.all([
        api.glimpses.getFriendsFeed(40),
        loadBinData(),
      ]);
      const res: any = feedRes;
      if (res.success && Array.isArray(res.data)) {
        setItems(res.data);
        if (typeof res.friendCount === 'number') setPartnerCount(res.friendCount);
      }
    } catch (err) {
      console.error('Failed to load partners feed:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleFindByIsbn = async () => {
    const q = isbnQuery.trim();
    if (!q || isbnSearching) return;
    setIsbnSearching(true);
    setIsbnError('');
    try {
      const res = await api.books.lookupByIsbn(q);
      if (res.success && res.data?.id) {
        setIsbnQuery('');
        setViewingUserId(res.data.id);
      } else {
        setIsbnError(res.error || 'ISBN not found');
      }
    } catch {
      setIsbnError('ISBN lookup failed');
    } finally {
      setIsbnSearching(false);
    }
  };

  const handleAcceptPlane = async (plane: IncomingPlane) => {
    setIncomingPlanes((prev) => prev.filter((p) => p.matchId !== plane.matchId));
    try {
      const res = await api.matches.accept(plane.matchId);
      if (res.success) {
        await loadAll();
      }
    } catch {
      loadBinData();
    }
  };

  const handleDeclinePlane = async (plane: IncomingPlane) => {
    setIncomingPlanes((prev) => prev.filter((p) => p.matchId !== plane.matchId));
    try {
      await api.matches.decline(plane.matchId);
    } catch {
      loadBinData();
    }
  };

  const handleTremble = async (id: string) => {
    setShakingId(id);
    setTimeout(() => setShakingId((cur) => (cur === id ? null : cur)), 480);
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
      loadAll();
    }
  };

  const handleResonate = async (id: string) => {
    const target = items.find((i) => i.glimpse.id === id);
    if (!target) return;
    const next = !target.hasResonated;
    if (next) {
      setResonatingId(id);
      setTimeout(() => setResonatingId((cur) => (cur === id ? null : cur)), 700);
    }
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
      loadAll();
    }
  };

  const openNotes = async (item: PartnerPageItem) => {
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

  const getAvatar = (u: any) => {
    if (u?.profile_photo) return u.profile_photo;
    if (u?.profilePhoto) return u.profilePhoto;
    const first = Array.isArray(u?.photos) ? u.photos[0] : null;
    if (typeof first === 'string' && first) return first;
    if (first && typeof first === 'object' && first.url) return first.url;
    return `https://i.pravatar.cc/150?u=${u?.id}`;
  };

  if (loading) {
    return (
      <div className="h-full bg-[#F1EDE4] flex items-center justify-center">
        <div className="text-center">
          <Loader className="animate-spin mx-auto mb-3 text-[#1A1918]" size={24} />
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6A63]">Loading partners</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full bg-[#F1EDE4] overflow-y-auto">
      {viewingUserId && (
        <PublicBooksModal userId={viewingUserId} onClose={() => setViewingUserId(null)} />
      )}

      {/* Minimal Header with Top-Center PAPER PLANE BIN */}
      <header className="sticky top-0 z-20 bg-[#FAF8F4]/95 backdrop-blur-md border-b border-[#E6E1D7]">
        <div className="max-w-xl mx-auto px-4 py-3 grid grid-cols-3 items-center">
          {/* Left: Discover Title */}
          <div>
            <h1 className="font-serif text-[20px] text-[#1A1918] leading-none">Discover</h1>
            <p className="text-[9px] uppercase tracking-[0.16em] text-[#787268] mt-1">
              {partnerCount} {partnerCount === 1 ? 'partner' : 'partners'}
            </p>
          </div>

          {/* Top Center: Paper Plane Bin */}
          <div className="flex justify-center">
            <motion.button
              whileTap={{ scale: 0.93 }}
              animate={
                incomingPlanes.length > 0
                  ? { rotate: [0, -3, 3, -2, 0] }
                  : { rotate: 0 }
              }
              transition={
                incomingPlanes.length > 0
                  ? { duration: 0.8, repeat: Infinity, repeatDelay: 3.5 }
                  : undefined
              }
              onClick={() => {
                setBinOpen(true);
                loadBinData();
              }}
              className={`relative h-9 px-3.5 rounded-full border flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] font-semibold transition-colors ${
                incomingPlanes.length > 0
                  ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4] shadow-sm'
                  : 'bg-white border-[#CFC9BC] text-[#1A1918] hover:bg-[#EAE5DA]'
              }`}
              title="Paper Plane Bin — Partner requests & libraries"
            >
              <Inbox size={14} />
              <span>Plane Bin</span>
              {incomingPlanes.length > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="ml-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FAF8F4] text-[#1A1918] text-[9px] font-bold flex items-center justify-center"
                >
                  {incomingPlanes.length}
                </motion.span>
              )}
            </motion.button>
          </div>

          {/* Right: Refresh */}
          <div className="flex justify-end">
            <button
              onClick={loadAll}
              title="Refresh partners feed"
              className="h-8 w-8 border border-[#CFC9BC] text-[#1A1918] flex items-center justify-center hover:bg-[#E7E2D7] transition-colors"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </div>
      </header>

      {/* Empty States */}
      {items.length === 0 ? (
        <div className="max-w-md mx-auto px-6 py-20 text-center">
          <div className="bg-[#FAF8F4] border border-[#CFC9BC] p-8 shadow-sm">
            <BookOpen size={28} strokeWidth={1.4} className="mx-auto mb-3 text-[#787268]" />
            <h2 className="font-serif text-xl text-[#1A1918] mb-2">
              {partnerCount === 0 ? 'No partners yet' : 'Quiet for now'}
            </h2>
            <p className="text-xs text-[#6E6A63] leading-relaxed mb-4">
              {partnerCount === 0
                ? 'Open the Pages tab to turn through random peoples’ pages. Tear a page to send a paper plane — collected requests land in the Plane Bin above.'
                : 'Your partners have not posted any public pages yet.'}
            </p>
            {incomingPlanes.length > 0 && (
              <button
                onClick={() => setBinOpen(true)}
                className="px-4 py-2 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em]"
              >
                Open Plane Bin ({incomingPlanes.length})
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Downward-scrolling Partners Content Stream */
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
              <motion.article
                key={item.glimpse.id}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                animate={
                  shakingId === item.glimpse.id
                    ? { x: [0, -6, 6, -4, 4, -2, 0] }
                    : { x: 0 }
                }
                transition={
                  shakingId === item.glimpse.id
                    ? { duration: 0.42, ease: 'easeInOut' }
                    : { duration: 0.35, ease: 'easeOut' }
                }
                className="bg-[#FAF8F4] border border-[#DDD7CB] shadow-[0_8px_24px_rgba(26,25,24,0.08)] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[#E6E1D7] flex items-center justify-between gap-3">
                  <button
                    onClick={() => setViewingUserId(item.user.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 group"
                  >
                    <img
                      src={getAvatar(item.user)}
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

                <button
                  type="button"
                  onClick={() => setViewingUserId(item.user.id)}
                  className="block w-full bg-[#DED9CF]"
                  title="Open partner's public library"
                >
                  <div className={`grid gap-[2px] ${imgs.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {imgs.slice(0, 4).map((src, i) => (
                      <img
                        key={src + i}
                        src={src}
                        alt="Partner page"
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

                  {/* Partners Action Bar: Tremble · Resonate · Notes */}
                  <div className="pt-2 border-t border-[#E6E1D7] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <motion.button
                        whileTap={{ scale: 0.92 }}
                        onClick={() => handleTremble(item.glimpse.id)}
                        className={`h-9 px-3 border text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 transition-colors ${
                          item.hasTrembled
                            ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4]'
                            : 'bg-white border-[#CFC9BC] text-[#1A1918] hover:bg-[#EAE5DA]'
                        }`}
                      >
                        <Activity size={13} />
                        Tremble {item.glimpse.trembles > 0 ? `(${item.glimpse.trembles})` : ''}
                      </motion.button>

                      <motion.button
                        whileTap={{ scale: 0.92 }}
                        onClick={() => handleResonate(item.glimpse.id)}
                        className={`relative overflow-visible h-9 px-3 border text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 transition-colors ${
                          item.hasResonated
                            ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4]'
                            : 'bg-white border-[#CFC9BC] text-[#1A1918] hover:bg-[#EAE5DA]'
                        }`}
                      >
                        {resonatingId === item.glimpse.id && (
                          <motion.span
                            initial={{ scale: 0.7, opacity: 0.7 }}
                            animate={{ scale: 2.1, opacity: 0 }}
                            transition={{ duration: 0.65, ease: 'easeOut' }}
                            className="absolute inset-0 border border-[#1A1918] pointer-events-none"
                          />
                        )}
                        <Radio size={13} />
                        Resonate {item.glimpse.resonates > 0 ? `(${item.glimpse.resonates})` : ''}
                      </motion.button>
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
              </motion.article>
            );
          })}
        </div>
      )}

      {/* PAPER PLANE BIN MODAL (Incoming Partner Requests + Public Partner Libraries) */}
      <AnimatePresence>
        {binOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setBinOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#FAF8F4] border border-[#CFC9BC] shadow-2xl max-h-[82vh] flex flex-col overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#E6E1D7] flex items-center justify-between">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.18em] text-[#787268] flex items-center gap-1">
                    <Send size={10} />
                    Paper Plane Bin
                  </p>
                  <h2 className="font-serif text-xl text-[#1A1918]">Partner Requests & Libraries</h2>
                </div>
                <button onClick={() => setBinOpen(false)} className="p-1.5 text-[#6E6A63] hover:text-[#1A1918]">
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#E6E1D7]">
                {/* Section 0: Find a physical friend by Book ISBN */}
                <div className="p-4 space-y-2 bg-[#F4F0E7]">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#787268]">
                    Find by Book ISBN
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleFindByIsbn();
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={isbnQuery}
                      onChange={(e) => setIsbnQuery(e.target.value)}
                      placeholder="978-T-XXXX-XXXX-X"
                      className="flex-1 px-3 py-2 bg-white border border-[#CFC9BC] font-mono text-xs focus:outline-none focus:border-[#1A1918]"
                    />
                    <button
                      type="submit"
                      disabled={!isbnQuery.trim() || isbnSearching}
                      className="px-3 py-2 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.12em] disabled:opacity-40"
                    >
                      {isbnSearching ? '...' : 'Open'}
                    </button>
                  </form>
                  {isbnError && <p className="text-[11px] text-red-700">{isbnError}</p>}
                </div>

                {/* Section 1: Incoming Paper Planes */}
                <div className="p-4 space-y-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#787268]">
                    Incoming Paper Planes ({incomingPlanes.length})
                  </p>
                  {incomingPlanes.length === 0 ? (
                    <p className="text-xs italic font-serif text-[#787268] py-3">
                      Your bin is empty right now.
                    </p>
                  ) : (
                    <AnimatePresence initial={false}>
                    {incomingPlanes.map((plane) => (
                      <motion.div
                        key={plane.matchId}
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 40, scale: 0.94 }}
                        transition={{ duration: 0.24 }}
                        className="bg-white border border-[#DED9CF] p-3 space-y-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={getAvatar(plane.user)}
                            alt={plane.user.name}
                            className="w-11 h-11 rounded-full object-cover border border-[#CFC9BC]"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-serif text-[15px] text-[#1A1918] truncate">{plane.user.name}</p>
                            <p className="text-[10px] uppercase tracking-[0.1em] text-[#787268] truncate">
                              @{plane.user.username || 'user'}
                            </p>
                          </div>
                        </div>

                        {plane.user.bio && (
                          <p className="text-xs font-serif italic text-[#4E4A44] line-clamp-2">{plane.user.bio}</p>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setViewingUserId(plane.user.id)}
                            className="flex-1 h-8 border border-[#CFC9BC] bg-[#FAF8F4] text-[#1A1918] text-[10px] uppercase tracking-[0.12em] flex items-center justify-center gap-1 hover:bg-[#EAE5DA]"
                          >
                            <BookOpen size={12} />
                            Library
                          </button>
                          <button
                            onClick={() => handleAcceptPlane(plane)}
                            className="flex-1 h-8 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.12em] flex items-center justify-center gap-1 hover:bg-[#33312E]"
                          >
                            <Check size={12} />
                            Accept
                          </button>
                          <button
                            onClick={() => handleDeclinePlane(plane)}
                            title="Decline"
                            className="h-8 w-8 border border-[#CFC9BC] bg-white text-[#6E6A63] flex items-center justify-center hover:bg-[#EAE5DA]"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </motion.div>
                    ))}
                    </AnimatePresence>
                  )}
                </div>

                {/* Section 2: Accepted Partners' Public Libraries */}
                <div className="p-4 space-y-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#787268]">
                    Partner Libraries ({partners.length})
                  </p>
                  {partners.length === 0 ? (
                    <p className="text-xs italic font-serif text-[#787268] py-2">
                      Accept a paper plane to browse your partner’s public library here.
                    </p>
                  ) : (
                    partners.map((p) => {
                      const name = p.user?.full_name || p.user?.name || p.user?.username || 'Partner';
                      return (
                        <button
                          key={p.matchId}
                          onClick={() => setViewingUserId(p.user.id)}
                          className="w-full p-2.5 bg-white border border-[#DED9CF] hover:bg-[#F4F0E7] flex items-center gap-3 text-left transition-colors"
                        >
                          <img
                            src={getAvatar(p.user)}
                            alt={name}
                            className="w-10 h-10 rounded-full object-cover border border-[#CFC9BC]"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-serif text-sm text-[#1A1918] truncate">{name}</p>
                            <p className="text-[10px] uppercase tracking-[0.1em] text-[#787268] truncate">
                              View public partner library
                            </p>
                          </div>
                          <BookOpen size={15} className="text-[#787268] flex-shrink-0" />
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
                        {c.user?.name || c.user?.username || 'Partner'}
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
