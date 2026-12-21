import { useRef, useState } from 'react';
import { X, Globe, Lock, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface BookReaderModalProps {
  book: {
    id: string;
    title: string;
    description?: string;
    pages: any[];
    isDisplayBook?: boolean;
  };
  initialIndex?: number;
  onClose: () => void;
  onToggleVisibility?: (pageId: string, currentPublic: boolean) => void;
}

type ReaderAnim = 'idle' | 'flipping' | 'unflipping';

export function BookReaderModal({
  book,
  initialIndex = 0,
  onClose,
  onToggleVisibility,
}: BookReaderModalProps) {
  const pages = Array.isArray(book.pages) ? book.pages : [];
  const [index, setIndex] = useState(Math.min(Math.max(0, initialIndex), Math.max(0, pages.length - 1)));
  const [animState, setAnimState] = useState<ReaderAnim>('idle');
  const [dragOffset, setDragOffset] = useState(0);
  const pointerStartX = useRef<number | null>(null);

  const current = pages[index] || null;
  const nextPage = pages[index + 1] || null;
  const prevPage = pages[index - 1] || null;

  const turnNext = () => {
    if (animState !== 'idle' || index >= pages.length - 1) return;
    setDragOffset(0);
    setAnimState('flipping');
    setTimeout(() => {
      setIndex((i) => Math.min(pages.length - 1, i + 1));
      setAnimState('idle');
    }, 420);
  };

  const turnPrev = () => {
    if (animState !== 'idle' || index <= 0) return;
    setDragOffset(0);
    setAnimState('unflipping');
    setTimeout(() => {
      setIndex((i) => Math.max(0, i - 1));
      setAnimState('idle');
    }, 380);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (animState !== 'idle') return;
    pointerStartX.current = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointerStartX.current === null || animState !== 'idle') return;
    const dx = e.clientX - pointerStartX.current;
    // Slight resistance at book ends
    if ((dx < 0 && index >= pages.length - 1) || (dx > 0 && index <= 0)) {
      setDragOffset(dx * 0.2);
    } else {
      setDragOffset(dx);
    }
  };

  const onPointerUp = () => {
    if (pointerStartX.current === null) return;
    const dx = dragOffset;
    pointerStartX.current = null;
    if (dx < -55 && index < pages.length - 1) {
      turnNext();
    } else if (dx > 55 && index > 0) {
      turnPrev();
    } else {
      setDragOffset(0);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const renderPage = (p: any, interactive: boolean) => {
    const imgs: string[] =
      Array.isArray(p.collagePhotos) && p.collagePhotos.length > 0
        ? p.collagePhotos
        : p.photoUrl
        ? [p.photoUrl]
        : [];

    return (
      <div className="w-full h-full bg-[#FAF8F4] border border-[#DDD7CB] rounded-r-lg rounded-l-[2px] shadow-[0_14px_40px_rgba(26,25,24,0.18),inset_12px_0_18px_-14px_rgba(26,25,24,0.22)] flex flex-col overflow-hidden select-none">
        {/* Folio Header */}
        <div className="px-4 py-3 border-b border-[#E6E1D7] flex items-center justify-between gap-2 bg-[#FAF8F4]">
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-[0.18em] text-[#787268] truncate">
              {p.pageType === 'daily' ? 'Daily Page' : 'Special Moment'}
              {formatDate(p.createdAt) ? ` — ${formatDate(p.createdAt)}` : ''}
            </p>
            <p className="font-serif text-xs text-[#1A1918]">
              p. {String(p.pageNumber || index + 1).padStart(2, '0')}
            </p>
          </div>

          {interactive && onToggleVisibility && (
            <motion.button
              whileTap={{ scale: 0.9, rotate: -4 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onToggleVisibility(p.id, Boolean(p.isPublic));
              }}
              className="px-2.5 py-1 border border-[#CFC9BC] bg-white text-[#1A1918] text-[9px] uppercase tracking-[0.12em] flex items-center gap-1 hover:bg-[#1A1918] hover:text-[#FAF8F4] transition-colors"
              title="Toggle Public / Private"
            >
              {p.isPublic ? <Globe size={10} /> : <Lock size={10} />}
              {p.isPublic ? 'Public' : 'Private'}
            </motion.button>
          )}
        </div>

        {/* Full Plate Image */}
        <div className="relative flex-1 min-h-0 bg-[#ECE8E0] overflow-hidden border-b border-[#E6E1D7]">
          {imgs.length === 1 ? (
            <img
              src={imgs[0]}
              alt={p.caption || 'Book page'}
              draggable={false}
              className="w-full h-full object-contain bg-[#F1EDE4]"
            />
          ) : imgs.length > 1 ? (
            <div className="w-full h-full grid grid-cols-2 gap-[2px] bg-[#DED9CF]">
              {imgs.slice(0, 4).map((src, i) => (
                <img
                  key={src + i}
                  src={src}
                  alt={`Page plate ${i + 1}`}
                  draggable={false}
                  className={`w-full h-full object-cover ${imgs.length === 3 && i === 0 ? 'col-span-2' : ''}`}
                />
              ))}
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[#8B8478]">
              <BookOpen size={30} strokeWidth={1.3} />
            </div>
          )}
        </div>

        {/* Reflections & Caption */}
        <div className="px-4 py-3 bg-[#FAF8F4] space-y-2 max-h-[30%] overflow-y-auto">
          {Array.isArray(p.answers) && p.answers.length > 0 && (
            <div className="space-y-1 pb-2 border-b border-[#E6E1D7]">
              {p.answers.map((qa: any, i: number) => (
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
            <p className="text-[13px] font-serif text-[#1A1918] leading-snug">
              {p.caption || 'Untitled page.'}
            </p>
            {p.mood && (
              <span className="text-[9px] uppercase tracking-[0.14em] text-[#787268] shrink-0">
                {p.mood}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const dragTilt = Math.max(-28, Math.min(28, dragOffset * 0.14));

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[220] bg-[#1A1918]/80 backdrop-blur-sm flex flex-col overflow-hidden"
      onClick={onClose}
    >
      {/* Reader Header */}
      <header
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 px-5 pt-4 pb-2 flex items-center justify-between max-w-md w-full mx-auto text-[#FAF8F4]"
      >
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-[0.2em] text-[#C9C1B2]">
            {book.isDisplayBook ? 'Display Book' : 'Volume'}
          </p>
          <h2 className="font-serif text-xl truncate leading-tight">{book.title}</h2>
        </div>
        <button
          onClick={onClose}
          className="w-9 h-9 border border-white/25 flex items-center justify-center hover:bg-white/15 transition-colors"
          title="Close book"
        >
          <X size={18} />
        </button>
      </header>

      {/* 3D Swipeable Book Stage */}
      <main
        onClick={(e) => e.stopPropagation()}
        className="flex-1 min-h-0 flex flex-col items-center justify-center px-5 py-4"
      >
        {!current ? (
          <div className="bg-[#FAF8F4] border border-[#CFC9BC] p-8 text-center max-w-xs">
            <BookOpen size={28} strokeWidth={1.4} className="mx-auto mb-3 text-[#787268]" />
            <p className="font-serif text-lg text-[#1A1918]">This book is empty.</p>
          </div>
        ) : (
          <div className="w-full max-w-[390px] h-full max-h-[600px] flex flex-col gap-3">
            <div
              className="relative w-full flex-1 min-h-0 touch-pan-y cursor-grab active:cursor-grabbing"
              style={{ perspective: '1800px' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {/* Stacked paper edges */}
              <div className="absolute inset-0 translate-x-[7px] translate-y-[7px] bg-[#E5DFD3] border border-[#D1CABD] rounded-r-lg pointer-events-none" />
              <div className="absolute inset-0 translate-x-[3.5px] translate-y-[3.5px] bg-[#EFEBE2] border border-[#D8D1C4] rounded-r-lg pointer-events-none" />

              {/* Underlying page revealed while swiping/flipping */}
              {dragOffset < 0 && nextPage && (
                <div className="absolute inset-0 pointer-events-none">{renderPage(nextPage, false)}</div>
              )}
              {dragOffset > 0 && prevPage && (
                <div className="absolute inset-0 pointer-events-none">{renderPage(prevPage, false)}</div>
              )}
              {animState === 'flipping' && nextPage && (
                <div className="absolute inset-0 pointer-events-none">{renderPage(nextPage, false)}</div>
              )}
              {animState === 'unflipping' && prevPage && (
                <div className="absolute inset-0 pointer-events-none">{renderPage(prevPage, false)}</div>
              )}

              {/* Active Page */}
              <AnimatePresence mode="sync">
                <motion.div
                  key={current.id || index}
                  className="absolute inset-0"
                  style={{
                    transformOrigin: dragOffset > 0 || animState === 'unflipping' ? 'right center' : 'left center',
                    transformStyle: 'preserve-3d',
                  }}
                  animate={
                    animState === 'flipping'
                      ? { rotateY: -110, x: -24, opacity: 0 }
                      : animState === 'unflipping'
                      ? { rotateY: 110, x: 24, opacity: 0 }
                      : { rotateY: dragTilt, x: dragOffset * 0.25, opacity: 1 }
                  }
                  transition={
                    animState === 'idle' && pointerStartX.current !== null
                      ? { duration: 0 }
                      : { duration: 0.4, ease: [0.32, 0.72, 0, 1] }
                  }
                >
                  {renderPage(current, true)}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Quiet Folio Footer + Swipe Hint */}
            <div className="shrink-0 flex items-center justify-between text-[#E6E1D7] text-[10px] uppercase tracking-[0.16em]">
              <span>
                {index + 1} / {pages.length}
              </span>
              <span className="opacity-70">Swipe left or right to turn</span>
            </div>

            {/* Thin progress rail */}
            <div className="h-[2px] w-full bg-white/15 overflow-hidden">
              <motion.div
                className="h-full bg-[#FAF8F4]"
                animate={{ width: `${((index + 1) / Math.max(1, pages.length)) * 100}%` }}
                transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              />
            </div>
          </div>
        )}
      </main>
    </motion.div>
  );
}
