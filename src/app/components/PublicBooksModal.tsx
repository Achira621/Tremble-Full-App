import { useEffect, useState } from 'react';
import { X, Loader, BookOpen, Scissors, Check } from 'lucide-react';
import api from '../../services/api';

interface PublicBooksModalProps {
  userId: string;
  onClose: () => void;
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
          setBooks(res.data.books || []);
          if (res.data.books && res.data.books.length > 0) {
            setActiveBookId(res.data.books[0].id);
          }
        }
      })
      .finally(() => setLoading(false));
  }, [userId]);

  const handleTearFriendRequest = async () => {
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
    <div className="fixed inset-0 z-[220] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#FFFDF8] border border-amber-200 rounded-3xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-amber-200/70 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2 text-stone-800">
            <BookOpen size={18} className="text-amber-700" />
            <span className="font-serif font-bold text-lg">
              {frontpage ? `${frontpage.name}'s Frontpage` : 'Public Books'}
            </span>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-amber-100 text-stone-600">
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center py-16">
            <Loader className="animate-spin text-amber-600" size={32} />
          </div>
        ) : !frontpage ? (
          <div className="p-10 text-center text-stone-500">Could not load this Frontpage.</div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Frontpage Card */}
            <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <img
                  src={frontpage.profilePhoto || frontpage.photos?.[0] || `https://i.pravatar.cc/150?u=${frontpage.id}`}
                  alt={frontpage.name}
                  className="w-16 h-16 rounded-2xl object-cover border border-amber-200"
                />
                <div className="flex-1 min-w-0">
                  <h3 className="font-serif font-bold text-xl text-stone-900">
                    {frontpage.name}, {frontpage.age}
                  </h3>
                  <p className="text-xs text-stone-500">@{frontpage.username}</p>
                  {frontpage.bio && <p className="text-sm text-stone-700 mt-1.5">{frontpage.bio}</p>}
                </div>
                <button
                  onClick={handleTearFriendRequest}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                    torn
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-600 text-white hover:bg-amber-700'
                  }`}
                >
                  {torn ? <Check size={14} /> : <Scissors size={14} />}
                  {torn ? 'Torn!' : 'Tear Page'}
                </button>
              </div>
              {frontpage.interests?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {frontpage.interests.map((interest: string) => (
                    <span key={interest} className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs">
                      {interest}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Public Books Shelf */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {books.map((book) => (
                <button
                  key={book.id}
                  onClick={() => setActiveBookId(book.id)}
                  className={`flex-shrink-0 px-3.5 py-2 rounded-2xl border text-sm font-medium transition-all ${
                    activeBook?.id === book.id
                      ? 'bg-stone-900 text-white border-stone-900 shadow'
                      : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-50'
                  }`}
                >
                  {book.emoji} {book.title}
                  <span className="ml-1.5 text-xs opacity-70">({book.pageCount})</span>
                </button>
              ))}
            </div>

            {/* Active Book Pages */}
            {activeBook && activeBook.pages.length > 0 ? (
              <div className="space-y-4">
                {activeBook.pages.map((p: any) => {
                  const imgs: string[] = p.collagePhotos?.length > 0 ? p.collagePhotos : (p.photoUrl ? [p.photoUrl] : []);
                  return (
                    <div key={p.id} className="bg-white rounded-2xl border border-amber-200/80 overflow-hidden shadow-sm">
                      <div className="px-3.5 py-2 border-b border-amber-100 flex items-center justify-between text-xs text-stone-500">
                        <span className="font-semibold text-amber-800">
                          {p.pageType === 'daily' ? 'Daily Page' : 'Special Moment'} · Page #{p.pageNumber}
                        </span>
                        <span>#{p.mood}</span>
                      </div>
                      <div className={`grid gap-1 p-1 bg-stone-50 ${imgs.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        {imgs.map((src, i) => (
                          <img
                            key={i}
                            src={src}
                            alt="Book page"
                            className={`w-full object-cover rounded-lg ${imgs.length === 1 ? 'aspect-[4/3]' : 'aspect-square'}`}
                          />
                        ))}
                      </div>
                      <div className="p-3.5 space-y-2">
                        {p.answers?.length > 0 && (
                          <div className="space-y-1.5 bg-amber-50/70 rounded-xl p-2.5">
                            {p.answers.map((qa: any, i: number) => (
                              <div key={i} className="text-xs">
                                <span className="font-semibold text-amber-900">{qa.question}</span>{' '}
                                <span className="text-stone-700">{qa.answer}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {p.caption && <p className="text-sm text-stone-800 font-serif">{p.caption}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-8 text-stone-400 text-sm">
                No public pages in this book yet.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
