import { useEffect, useState } from 'react';
import { X, Loader, Book, Plane, Grid, Scissors, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import api from '../../services/api';

interface PublicBooksModalProps {
  userId: string;
  onClose: () => void;
}

function getBookIcon(slug?: string) {
  if (slug === 'travel') return <Plane size={13} />;
  if (slug === 'patterns') return <Grid size={13} />;
  return <Book size={13} />;
}

export function PublicBooksModal({ userId, onClose }: PublicBooksModalProps) {
  const [loading, setLoading] = useState(true);
  const [frontpage, setFrontpage] = useState<any>(null);
  const [books, setBooks] = useState<any[]>([]);
  const [activeBookId, setActiveBookId] = useState<string>('');
  const [torn, setTorn] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.books
      .getUserPublicBooks(userId)
      .then((res) => {
        if (res.success && res.data) {
          setFrontpage(res.data.frontpage);
          const list = res.data.books || [];
          setBooks(list);
          const displayId = res.data.frontpage?.displayBookId;
          const preferred = list.find((b: any) => b.id === displayId) || list[0];
          if (preferred) setActiveBookId(preferred.id);
        }
      })
      .finally(() => setLoading(false));
  }, [userId]);

  const handleTearRequest = async () => {
    if (torn) return;
    setTorn(true);
    try {
      await api.matches.like(userId);
    } catch {
      setTorn(false);
    }
  };

  const activeBook = books.find((b) => b.id === activeBookId) || books[0];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{ perspective: '1400px' }}
      className="fixed inset-0 z-[220] bg-black/55 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ rotateY: -22, scale: 0.92, opacity: 0, x: -16 }}
        animate={{ rotateY: 0, scale: 1, opacity: 1, x: 0 }}
        exit={{ rotateY: 16, scale: 0.94, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 26 }}
        style={{ transformOrigin: 'left center' }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F4] border border-[#CFC9BC] w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-[#E6E1D7] flex items-center justify-between bg-[#FAF8F4]">
          <div>
            <p className="text-[9px] uppercase tracking-[0.18em] text-[#787268]">Partner Library</p>
            <h2 className="font-serif text-lg text-[#1A1918]">
              {frontpage ? frontpage.name : 'Public Books'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#6E6A63] hover:text-[#1A1918]">
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center py-16">
            <Loader className="animate-spin text-[#1A1918]" size={24} />
          </div>
        ) : !frontpage ? (
          <div className="p-10 text-center text-sm font-serif text-[#787268]">Frontpage unavailable.</div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <div className="bg-white border border-[#DED9CF] p-4 flex items-start gap-3.5">
              <img
                src={frontpage.profilePhoto || frontpage.photos?.[0] || `https://i.pravatar.cc/150?u=${frontpage.id}`}
                alt={frontpage.name}
                className="w-16 h-16 object-cover border border-[#D4CEC2]"
              />
              <div className="flex-1 min-w-0">
                <h3 className="font-serif text-xl text-[#1A1918]">
                  {frontpage.name}, {frontpage.age}
                </h3>
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#787268]">@{frontpage.username}</p>
                {frontpage.bio && <p className="text-sm font-serif text-[#4E4A44] mt-1.5">{frontpage.bio}</p>}
              </div>
              <motion.button
                whileTap={{ scale: 0.9, rotate: -4 }}
                onClick={handleTearRequest}
                className={`px-3 py-2 text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 flex-shrink-0 transition-colors ${
                  torn ? 'border border-[#1A1918] text-[#1A1918]' : 'bg-[#1A1918] text-[#FAF8F4]'
                }`}
              >
                {torn ? <Check size={12} /> : <Scissors size={12} />}
                {torn ? 'Sent' : 'Request'}
              </motion.button>
            </div>

            {/* Public Books Tabs (zero emojis) */}
            <div className="flex gap-2 overflow-x-auto pb-1 border-b border-[#E6E1D7]">
              {books.map((book) => (
                <button
                  key={book.id}
                  onClick={() => setActiveBookId(book.id)}
                  className={`relative flex-shrink-0 px-3 py-2 text-[11px] uppercase tracking-[0.1em] flex items-center gap-1.5 transition-colors ${
                    activeBook?.id === book.id
                      ? 'text-[#1A1918] font-semibold'
                      : 'text-[#787268] hover:text-[#1A1918]'
                  }`}
                >
                  {getBookIcon(book.slug)}
                  {book.title} ({book.pageCount})
                  {book.isDisplayBook && (
                    <span className="ml-1 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.12em] bg-[#1A1918] text-[#FAF8F4]">
                      Display
                    </span>
                  )}
                  {activeBook?.id === book.id && (
                    <motion.span
                      layoutId="public-book-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1A1918]"
                    />
                  )}
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait">
            {activeBook && activeBook.pages.length > 0 ? (
              <motion.div
                key={activeBook.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                {activeBook.pages.map((p: any) => {
                  const imgs: string[] = p.collagePhotos?.length > 0 ? p.collagePhotos : (p.photoUrl ? [p.photoUrl] : []);
                  return (
                    <div key={p.id} className="bg-white border border-[#DED9CF] overflow-hidden">
                      <div className="px-3.5 py-2 border-b border-[#EBE6DC] flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-[#787268]">
                        <span>{p.pageType === 'daily' ? 'Daily Page' : 'Moment'} — p. {p.pageNumber}</span>
                        <span>{p.mood}</span>
                      </div>
                      <div className={`grid gap-[2px] bg-[#DED9CF] ${imgs.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        {imgs.map((src, i) => (
                          <img
                            key={i}
                            src={src}
                            alt="Book page"
                            className={`w-full object-cover ${imgs.length === 1 ? 'aspect-[4/3]' : 'aspect-square'}`}
                          />
                        ))}
                      </div>
                      {(p.answers?.length > 0 || p.caption) && (
                        <div className="p-3.5 space-y-2">
                          {p.answers?.map((qa: any, i: number) => (
                            <p key={i} className="text-xs text-[#4E4A44]">
                              <span className="uppercase tracking-[0.06em] text-[9px] text-[#8B8478] mr-1.5">{qa.question}</span>
                              <span className="font-serif italic text-[#1A1918]">{qa.answer}</span>
                            </p>
                          ))}
                          {p.caption && <p className="text-sm font-serif text-[#1A1918]">{p.caption}</p>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </motion.div>
            ) : (
              <motion.p
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="text-center py-8 text-xs italic font-serif text-[#787268]"
              >
                No public pages in this book yet.
              </motion.p>
            )}
            </AnimatePresence>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
