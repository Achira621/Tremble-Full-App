import { useState, useEffect } from 'react';
import {
  Home,
  Compass,
  MessageCircle,
  BookOpen,
  Book,
  Plane,
  Grid,
  Plus,
  X,
  Check,
  ImagePlus,
  Trash2,
  Globe,
  Lock,
  Copy,
  Share2,
  QrCode,
  ChevronRight,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Onboarding, UserProfile } from './components/onboarding';
import { Discovery } from './components/discovery';
import { Feed } from './components/feed';
import { Messages } from './components/messages';
import { CreateGlimpseModal } from './components/CreateGlimpseModal';
import { PublicBooksModal } from './components/PublicBooksModal';
import { BookReaderModal } from './components/BookReaderModal';
import { TokenManager } from '../services/api';
import api from '../services/api';
import { compressImage } from '../utils/compressImage';

type View = 'feed' | 'discover' | 'messages' | 'frontpage';

interface UserSettings {
  privateProfile: boolean;
  showAge: boolean;
  notifyMatches: boolean;
  notifyMessages: boolean;
}

const SETTINGS_KEY = 'tremble_user_settings';
const DEFAULT_SETTINGS: UserSettings = {
  privateProfile: false,
  showAge: true,
  notifyMatches: true,
  notifyMessages: true,
};

function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [currentView, setCurrentView] = useState<View>('discover');
  const [likes, setLikes] = useState<any[]>([]);
  const [passes, setPasses] = useState<any[]>([]);
  const [superLikes, setSuperLikes] = useState<any[]>([]);
  const [matchesCount, setMatchesCount] = useState(0);
  const [books, setBooks] = useState<any[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [userIsbn, setUserIsbn] = useState<string>('');
  const [copiedIsbn, setCopiedIsbn] = useState(false);
  const [isbnUserId, setIsbnUserId] = useState<string | null>(null);
  const [readingBook, setReadingBook] = useState<{ bookId: string; initialIndex: number } | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // Modals
  const [activeModal, setActiveModal] = useState<'edit' | 'privacy' | 'notifications' | 'newBook' | 'isbn' | null>(null);
  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const [editName, setEditName] = useState('');
  const [editAge, setEditAge] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editInterests, setEditInterests] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // New book form
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookDesc, setNewBookDesc] = useState('');
  const [newBookPublic, setNewBookPublic] = useState(true);
  const [creatingBook, setCreatingBook] = useState(false);

  const renderBookIcon = (slug?: string) => {
    if (slug === 'travel') return <Plane size={14} />;
    if (slug === 'patterns') return <Grid size={14} />;
    return <Book size={14} />;
  };

  const fetchMatchesCount = async () => {
    try {
      const res = await api.matches.getMatches();
      if (res.success && Array.isArray(res.data)) {
        setMatchesCount(res.data.length);
      }
    } catch {
      // ignore
    }
  };

  const fetchMyBooks = async () => {
    try {
      const res = await api.books.getMy();
      if (res.success && Array.isArray(res.data)) {
        setBooks(res.data);
        setSelectedBookId((prev) => prev || (res.data[0]?.id ?? ''));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const checkSession = async () => {
      const token = TokenManager.getToken();
      if (token) {
        try {
          const me = await api.auth.getCurrentUser();
          if (me.success && me.data) {
            const d: any = me.data;
            const rawPhotos = Array.isArray(d.photos) ? d.photos : [];
            const photoUrls = rawPhotos.map((p: any) => (typeof p === 'string' ? p : p?.url)).filter(Boolean);
            setUserProfile({
              id: d.id,
              name: d.name || d.fullName || d.username || 'User',
              age: d.age || 25,
              bio: d.bio || '',
              bioText: d.bio || '',
              interests: Array.isArray(d.interests) ? d.interests : [],
              photos: photoUrls,
              vibeBadges: Array.isArray(d.vibeBadges) ? d.vibeBadges : [],
            });
            if (d.isbn) setUserIsbn(d.isbn);
            setHasCompletedOnboarding(true);
            fetchMatchesCount();
            fetchMyBooks();
          } else {
            TokenManager.removeToken();
          }
        } catch {
          setHasCompletedOnboarding(true);
          setUserProfile({
            id: 'session',
            name: 'User',
            age: 25,
            bio: '',
            bioText: '',
            interests: [],
            photos: [],
            vibeBadges: [],
          });
        }
      }
      setIsLoading(false);
    };
    checkSession();
  }, []);

  // Intercept browser/device Back button so it always returns to Discover instead of exiting the app
  useEffect(() => {
    if (!hasCompletedOnboarding) return;
    window.history.replaceState({ trembleView: 'discover' }, '', window.location.href);
    window.history.pushState({ trembleView: currentView }, '', window.location.href);

    const handlePopState = () => {
      if (readingBook) {
        setReadingBook(null);
        window.history.pushState({ trembleView: currentView }, '', window.location.href);
        return;
      }
      if (showUploadModal) {
        setShowUploadModal(false);
        window.history.pushState({ trembleView: currentView }, '', window.location.href);
        return;
      }
      if (activeModal) {
        setActiveModal(null);
        window.history.pushState({ trembleView: currentView }, '', window.location.href);
        return;
      }
      setCurrentView('discover');
      window.history.pushState({ trembleView: 'discover' }, '', window.location.href);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [hasCompletedOnboarding, currentView, showUploadModal, activeModal, readingBook]);

  const navigateToView = (view: View) => {
    if (view === currentView) return;
    setCurrentView(view);
    if (hasCompletedOnboarding) {
      window.history.pushState({ trembleView: view }, '', window.location.href);
    }
  };

  // Handle shareable ISBN links (?isbn=978-T-XXXX-XXXX-X) -> opens friend's Partner Library to send a paper plane instantly!
  useEffect(() => {
    if (!hasCompletedOnboarding) return;
    const params = new URLSearchParams(window.location.search);
    const isbnParam = params.get('isbn');
    if (isbnParam) {
      api.books.lookupByIsbn(isbnParam).then((res) => {
        if (res.success && res.data?.id) {
          setIsbnUserId(res.data.id);
        }
      });
    }
  }, [hasCompletedOnboarding]);

  const handleCopyIsbn = async () => {
    if (!userIsbn) return;
    const shareUrl = `${window.location.origin}/?isbn=${encodeURIComponent(userIsbn)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedIsbn(true);
      setTimeout(() => setCopiedIsbn(false), 2000);
    } catch {
      prompt('Copy your ISBN link:', shareUrl);
    }
  };

  const handleShareIsbn = async () => {
    if (!userIsbn) return;
    const shareUrl = `${window.location.origin}/?isbn=${encodeURIComponent(userIsbn)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${userProfile?.name || 'My'} Tremble Book`,
          text: `Open my book (ISBN ${userIsbn}) and send me a paper plane on Tremble.`,
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled or fallback to copy
      }
    }
    handleCopyIsbn();
  };

  const handleOnboardingComplete = (profile: UserProfile) => {
    setUserProfile(profile);
    if ((profile as any).isbn) setUserIsbn((profile as any).isbn);
    setHasCompletedOnboarding(true);
    fetchMatchesCount();
    fetchMyBooks();
  };

  const handleLogout = () => {
    TokenManager.removeToken();
    setUserProfile(null);
    setHasCompletedOnboarding(false);
    setCurrentView('feed');
    setLikes([]);
    setPasses([]);
    setSuperLikes([]);
    setMatchesCount(0);
    setBooks([]);
    setSelectedBookId('');
  };

  const handleLike = (profile: any) => {
    setLikes((prev) => [...prev, profile]);
    fetchMatchesCount();
  };

  const handlePass = (profile: any) => {
    setPasses((prev) => [...prev, profile]);
  };

  const handleSuperLike = (profile: any) => {
    setSuperLikes((prev) => [...prev, profile]);
    fetchMatchesCount();
  };

  const handleUndo = (profile: any, action: 'like' | 'pass' | 'superlike') => {
    if (action === 'like') setLikes((prev) => prev.filter((p) => p.id !== profile.id));
    if (action === 'pass') setPasses((prev) => prev.filter((p) => p.id !== profile.id));
    if (action === 'superlike') setSuperLikes((prev) => prev.filter((p) => p.id !== profile.id));
    fetchMatchesCount();
  };

  const openEditProfile = () => {
    if (!userProfile) return;
    setEditName(userProfile.name || '');
    setEditAge(String(userProfile.age || 25));
    setEditBio(userProfile.bio || '');
    setEditInterests((userProfile.interests || []).join(', '));
    setSaveMessage('');
    setActiveModal('edit');
  };

  const handleAddProfilePhoto = async (file: File) => {
    if (!userProfile || uploadingPhoto) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImage(file, { maxEdge: 1080, quality: 0.78 });
      const formData = new FormData();
      formData.append('file', compressed, compressed.name);
      const base = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
      const uploadUrl =
        typeof window !== 'undefined' &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1' &&
        (!base || base.includes('localhost'))
          ? '/api/media/upload'
          : `${base}/api/media/upload`;

      const res = await fetch(uploadUrl, { method: 'POST', body: formData });
      const result = await res.json();
      const uploadedUrl = result?.data?.url;
      if (!result.success || !uploadedUrl) {
        alert(result.error || 'Photo upload failed');
        return;
      }

      const nextPhotos = [...(userProfile.photos || []), uploadedUrl];
      const saveRes = await api.users.updateProfile({ photos: nextPhotos } as any);
      if (saveRes.success) {
        setUserProfile({ ...userProfile, photos: nextPhotos });
      }
    } catch {
      alert('Photo upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemoveProfilePhoto = async (indexToRemove: number) => {
    if (!userProfile) return;
    const nextPhotos = (userProfile.photos || []).filter((_, i) => i !== indexToRemove);
    const saveRes = await api.users.updateProfile({ photos: nextPhotos } as any);
    if (saveRes.success) {
      setUserProfile({ ...userProfile, photos: nextPhotos });
    }
  };

  const handleSaveProfile = async () => {
    if (!userProfile) return;
    setSavingProfile(true);
    setSaveMessage('');
    const parsedInterests = editInterests
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedAge = parseInt(editAge, 10) || userProfile.age;

    try {
      const res = await api.users.updateProfile({
        name: editName.trim() || userProfile.name,
        age: parsedAge,
        bio: editBio.trim(),
        interests: parsedInterests,
      } as any);
      if (res.success) {
        setUserProfile({
          ...userProfile,
          name: editName.trim() || userProfile.name,
          age: parsedAge,
          bio: editBio.trim(),
          bioText: editBio.trim(),
          interests: parsedInterests,
        });
        setSaveMessage('Saved!');
        setTimeout(() => setActiveModal(null), 500);
      } else {
        setSaveMessage(res.error || 'Could not save Frontpage');
      }
    } catch {
      setSaveMessage('Network error while saving');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateBook = async () => {
    if (!newBookTitle.trim() || creatingBook) return;
    setCreatingBook(true);
    try {
      const res = await api.books.create({
        title: newBookTitle.trim(),
        emoji: '',
        description: newBookDesc.trim(),
        isPublic: newBookPublic,
      });
      if (res.success && res.data) {
        setBooks((prev) => [...prev, res.data]);
        setSelectedBookId(res.data.id);
        setNewBookTitle('');
        setNewBookDesc('');
        setActiveModal(null);
      }
    } finally {
      setCreatingBook(false);
    }
  };

  const handleSetDisplayBook = async (bookId: string) => {
    setBooks((prev) =>
      prev.map((b) => ({ ...b, isDisplayBook: b.id === bookId }))
    );
    await api.books.setDisplayBook(bookId);
  };

  const handleTogglePageVisibility = async (pageId: string, currentPublic: boolean) => {
    const nextPublic = !currentPublic;
    setBooks((prev) =>
      prev.map((b) => ({
        ...b,
        pages: b.pages.map((p: any) => (p.id === pageId ? { ...p, isPublic: nextPublic } : p)),
      }))
    );
    await api.glimpses.toggleVisibility(pageId, nextPublic);
    setFeedRefreshKey((k) => k + 1);
  };

  const toggleSetting = (key: keyof UserSettings) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#FBF6EE]">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-stone-600 font-serif">Opening your books...</p>
        </div>
      </div>
    );
  }

  if (!hasCompletedOnboarding || !userProfile) {
    return <Onboarding onComplete={handleOnboardingComplete} />;
  }

  const activeBook = books.find((b) => b.id === selectedBookId) || books[0];

  return (
    <div className="h-dvh h-screen flex flex-col relative overflow-hidden bg-[#FBF6EE]">
      {/* Version Badge */}
      <div className="absolute top-2 left-2 z-[100] bg-[#1A1918]/75 text-[#FAF8F4] text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 pointer-events-none">
        v4.2
      </div>

      {/* Own Book Reader Modal (3D swipe-to-turn pages) */}
      <AnimatePresence>
        {readingBook && (() => {
          const targetBook = books.find((b) => b.id === readingBook.bookId);
          if (!targetBook) return null;
          return (
            <BookReaderModal
              book={targetBook}
              initialIndex={readingBook.initialIndex}
              onClose={() => setReadingBook(null)}
              onToggleVisibility={handleTogglePageVisibility}
            />
          );
        })()}
      </AnimatePresence>

      {/* Shared ISBN Partner Library Modal */}
      {isbnUserId && (
        <PublicBooksModal userId={isbnUserId} onClose={() => setIsbnUserId(null)} />
      )}

      {/* Two-Part Glimpse Studio (Daily Collage Page + Special Moment) */}
      {showUploadModal && (
        <CreateGlimpseModal
          onClose={() => setShowUploadModal(false)}
          onSuccess={() => {
            setShowUploadModal(false);
            setFeedRefreshKey((k) => k + 1);
            fetchMyBooks();
            setCurrentView('feed');
          }}
        />
      )}

      {/* Modals: Edit Frontpage, New Book, Privacy, Notifications */}
      <AnimatePresence>
      {activeModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{ perspective: '1200px' }}
          onClick={() => setActiveModal(null)}
          className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={
              activeModal === 'isbn'
                ? { opacity: 0, rotateX: -24, scale: 0.92 }
                : { opacity: 0, y: 16, scale: 0.96 }
            }
            animate={{ opacity: 1, rotateX: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FAF8F4] border border-[#CFC9BC] shadow-2xl w-full max-w-md p-6 relative max-h-[90vh] overflow-y-auto"
          >
            <button
              onClick={() => setActiveModal(null)}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-amber-100 text-stone-600"
            >
              <X size={20} />
            </button>

            {activeModal === 'edit' && (
              <div className="space-y-4">
                <h2 className="text-xl font-serif font-bold text-stone-900">Edit Frontpage</h2>
                <div>
                  <label className="text-xs font-semibold text-stone-500 uppercase">Name</label>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl bg-white border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-500 uppercase">Age</label>
                  <input
                    type="number"
                    min={18}
                    max={120}
                    value={editAge}
                    onChange={(e) => setEditAge(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl bg-white border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-500 uppercase">Frontpage Bio</label>
                  <textarea
                    rows={3}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl bg-white border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-500 uppercase">Interests (comma separated)</label>
                  <input
                    value={editInterests}
                    onChange={(e) => setEditInterests(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl bg-white border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
                {saveMessage && (
                  <p className="text-sm font-medium text-amber-700 flex items-center gap-1">
                    {saveMessage === 'Saved!' && <Check size={16} />}
                    {saveMessage}
                  </p>
                )}
                <button
                  onClick={handleSaveProfile}
                  disabled={savingProfile}
                  className="w-full py-3 rounded-xl bg-stone-900 text-white font-semibold disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Frontpage'}
                </button>
              </div>
            )}

            {activeModal === 'newBook' && (
              <div className="space-y-4">
                <h2 className="text-xl font-serif font-bold text-stone-900">Create a New Book</h2>
                <input
                  value={newBookTitle}
                  onChange={(e) => setNewBookTitle(e.target.value)}
                  placeholder="Book title (e.g. Recipes, Sketchbook)"
                  className="w-full px-4 py-2.5 bg-white border border-[#CFC9BC] text-sm font-serif focus:outline-none focus:border-[#1A1918]"
                />
                <textarea
                  rows={2}
                  value={newBookDesc}
                  onChange={(e) => setNewBookDesc(e.target.value)}
                  placeholder="Short note about this book..."
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50 cursor-pointer">
                  <span className="text-sm text-stone-800">Make this book public</span>
                  <input
                    type="checkbox"
                    checked={newBookPublic}
                    onChange={() => setNewBookPublic((v) => !v)}
                    className="w-5 h-5 accent-amber-600"
                  />
                </label>
                <button
                  onClick={handleCreateBook}
                  disabled={!newBookTitle.trim() || creatingBook}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 to-rose-500 text-white font-semibold disabled:opacity-50"
                >
                  {creatingBook ? 'Creating...' : 'Create Book'}
                </button>
              </div>
            )}

            {activeModal === 'privacy' && (
              <div className="space-y-4">
                <h2 className="text-xl font-serif font-bold text-stone-900">Privacy Settings</h2>
                <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50 cursor-pointer">
                  <span className="text-stone-800">Private Frontpage</span>
                  <input
                    type="checkbox"
                    checked={settings.privateProfile}
                    onChange={() => toggleSetting('privateProfile')}
                    className="w-5 h-5 accent-amber-600"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50 cursor-pointer">
                  <span className="text-stone-800">Show my age</span>
                  <input
                    type="checkbox"
                    checked={settings.showAge}
                    onChange={() => toggleSetting('showAge')}
                    className="w-5 h-5 accent-amber-600"
                  />
                </label>
              </div>
            )}

            {activeModal === 'isbn' && userIsbn && (
              <div className="space-y-4 text-center">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.2em] text-[#787268]">Personal Book Identifier</p>
                  <h2 className="text-xl font-serif text-[#1A1918] mt-1">Share Your Library</h2>
                </div>
                <div className="inline-block p-3 bg-white border border-[#DED9CF]">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=4&color=1A1918&bgcolor=FFFFFF&data=${encodeURIComponent(`${typeof window !== 'undefined' ? window.location.origin : 'https://tremble-full-app.vercel.app'}/?isbn=${userIsbn}`)}`}
                    alt="Book ISBN QR Code"
                    className="w-44 h-44"
                  />
                </div>
                <p className="font-mono text-sm font-semibold text-[#1A1918] tracking-wide">{userIsbn}</p>
                <p className="text-xs font-serif italic text-[#6E6A63]">
                  Friends can scan this QR or enter your ISBN in the Plane Bin to send you a paper plane.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleCopyIsbn}
                    className="flex-1 py-2.5 border border-[#1A1918] text-[#1A1918] text-[10px] uppercase tracking-[0.14em] flex items-center justify-center gap-1.5 hover:bg-[#EFEBE2]"
                  >
                    {copiedIsbn ? <Check size={13} /> : <Copy size={13} />}
                    {copiedIsbn ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    onClick={handleShareIsbn}
                    className="flex-1 py-2.5 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em] flex items-center justify-center gap-1.5 hover:bg-[#33312E]"
                  >
                    <Share2 size={13} />
                    Share
                  </button>
                </div>
              </div>
            )}

            {activeModal === 'notifications' && (
              <div className="space-y-4">
                <h2 className="text-xl font-serif font-bold text-stone-900">Notifications</h2>
                <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50 cursor-pointer">
                  <span className="text-stone-800">New page tears & matches</span>
                  <input
                    type="checkbox"
                    checked={settings.notifyMatches}
                    onChange={() => toggleSetting('notifyMatches')}
                    className="w-5 h-5 accent-amber-600"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50 cursor-pointer">
                  <span className="text-stone-800">New messages</span>
                  <input
                    type="checkbox"
                    checked={settings.notifyMessages}
                    onChange={() => toggleSetting('notifyMessages')}
                    className="w-5 h-5 accent-amber-600"
                  />
                </label>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {currentView === 'feed' && (
          <Feed
            key={feedRefreshKey}
            currentUserName={userProfile.name}
            currentUserPhoto={userProfile.photos[0] || `https://i.pravatar.cc/150?u=${userProfile.id}`}
          />
        )}
        {currentView === 'discover' && (
          <Discovery
            onLike={handleLike}
            onPass={handlePass}
            onSuperLike={handleSuperLike}
            onUndo={handleUndo}
          />
        )}
        {currentView === 'messages' && <Messages currentUserId={userProfile.id} />}
        {currentView === 'frontpage' && (
          <div className="h-full bg-[#F1EDE4] overflow-y-auto">
            <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-28 space-y-6">
              {/* FRONTPAGE SHEET (archival cotton paper, compact ISBN colophon) */}
              <section className="bg-[#FAF8F4] border border-[#DDD7CB] shadow-[0_8px_28px_rgba(26,25,24,0.08)] relative overflow-hidden">
                {/* Binding spine rule */}
                <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#1A1918]" />

                <div className="pl-6 pr-5 py-5 space-y-5">
                  {/* Top Folio Header */}
                  <div className="flex items-center justify-between border-b border-[#E6E1D7] pb-2.5">
                    <span className="text-[9px] uppercase tracking-[0.22em] text-[#787268]">Frontpage</span>
                    {/* Compact inline ISBN colophon (zero clutter!) */}
                    {userIsbn && (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={handleCopyIsbn}
                          title="Copy shareable ISBN link"
                          className="font-mono text-[10px] text-[#6E6A63] hover:text-[#1A1918] tracking-wide flex items-center gap-1 transition-colors"
                        >
                          <span>ISBN {userIsbn}</span>
                          {copiedIsbn ? <Check size={11} className="text-[#1A1918]" /> : <Copy size={11} />}
                        </button>
                        <button
                          onClick={() => setActiveModal('isbn')}
                          title="Open QR Code & Share"
                          className="p-1 text-[#6E6A63] hover:text-[#1A1918] border border-transparent hover:border-[#CFC9BC] transition-colors"
                        >
                          <QrCode size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Cover Identity */}
                  <div className="flex items-start gap-4">
                    <img
                      src={userProfile.photos[0] || `https://i.pravatar.cc/150?u=${userProfile.id}`}
                      alt={userProfile.name}
                      className="w-20 h-24 object-cover border border-[#CFC9BC] flex-shrink-0 bg-[#ECE8E0]"
                    />
                    <div className="flex-1 min-w-0">
                      <h1 className="text-2xl sm:text-3xl font-serif text-[#1A1918] leading-tight truncate">
                        {userProfile.name}
                        {settings.showAge ? `, ${userProfile.age}` : ''}
                      </h1>
                      <p className="text-[13px] font-serif italic text-[#4E4A44] mt-1.5 leading-relaxed">
                        {userProfile.bio || 'No note yet. Tap Edit Frontpage to add one.'}
                      </p>
                    </div>
                  </div>

                  {/* Interests (crisp editorial small-caps) */}
                  {userProfile.interests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {userProfile.interests.map((interest) => (
                        <span
                          key={interest}
                          className="px-2.5 py-1 border border-[#D4CEC2] bg-white text-[#4E4A44] text-[10px] uppercase tracking-[0.12em]"
                        >
                          {interest}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Ledger Stats Row */}
                  <div className="grid grid-cols-3 border-t border-b border-[#E6E1D7] divide-x divide-[#E6E1D7] py-3">
                    <div className="text-center">
                      <div className="text-xl font-serif text-[#1A1918] leading-none">{books.length}</div>
                      <div className="text-[9px] uppercase tracking-[0.16em] text-[#787268] mt-1">Volumes</div>
                    </div>
                    <div className="text-center">
                      <div className="text-xl font-serif text-[#1A1918] leading-none">{likes.length + superLikes.length}</div>
                      <div className="text-[9px] uppercase tracking-[0.16em] text-[#787268] mt-1">Kept</div>
                    </div>
                    <div className="text-center">
                      <div className="text-xl font-serif text-[#1A1918] leading-none">{matchesCount}</div>
                      <div className="text-[9px] uppercase tracking-[0.16em] text-[#787268] mt-1">Partners</div>
                    </div>
                  </div>

                  {/* Compact Frontpage Plates (Photos) */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[9px] uppercase tracking-[0.18em] text-[#787268]">
                        Plates ({userProfile.photos.length})
                      </span>
                      <label className="text-[10px] uppercase tracking-[0.12em] text-[#1A1918] hover:underline cursor-pointer flex items-center gap-1">
                        <ImagePlus size={12} />
                        {uploadingPhoto ? 'Uploading...' : 'Add Plate'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingPhoto}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleAddProfilePhoto(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {userProfile.photos.map((photo, i) => (
                        <div key={i} className="relative group aspect-[3/4] bg-[#ECE8E0] border border-[#DED9CF] overflow-hidden">
                          <img src={photo} alt={`Plate ${i + 1}`} className="w-full h-full object-cover" />
                          <button
                            onClick={() => handleRemoveProfilePhoto(i)}
                            className="absolute top-1 right-1 w-6 h-6 bg-[#1A1918]/80 text-[#FAF8F4] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-700"
                            title="Remove photo"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                      <label className="aspect-[3/4] border border-dashed border-[#CFC9BC] bg-white/60 text-[#787268] hover:text-[#1A1918] hover:border-[#1A1918] flex flex-col items-center justify-center cursor-pointer transition-colors">
                        <Plus size={18} strokeWidth={1.5} />
                        <span className="text-[9px] uppercase tracking-[0.12em] mt-1">
                          {uploadingPhoto ? '...' : 'Add'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingPhoto}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleAddProfilePhoto(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </section>

              {/* OVERHAULED PHYSICAL BOOKSHELF LIBRARY */}
              <section className="bg-[#FAF8F4] border border-[#DDD7CB] shadow-[0_8px_28px_rgba(26,25,24,0.08)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E6E1D7] flex items-center justify-between">
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.22em] text-[#787268]">Personal Archive</p>
                    <h2 className="text-xl font-serif text-[#1A1918] leading-tight">Library</h2>
                  </div>
                  <button
                    onClick={() => setActiveModal('newBook')}
                    className="h-8 px-3 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em] flex items-center gap-1 hover:bg-[#33312E] transition-colors"
                  >
                    <Plus size={12} />
                    New Volume
                  </button>
                </div>

                {/* Hardcover Book Shelf Rail */}
                <div className="px-5 pt-5 pb-0 bg-[#EFEBE2] border-b-[6px] border-[#C9C1B2]">
                  <div className="flex items-end gap-3 overflow-x-auto pb-0">
                    {books.map((b, idx) => {
                      const clothColors = [
                        'bg-[#1A1918] text-[#FAF8F4]',
                        'bg-[#4A3531] text-[#FAF8F4]',
                        'bg-[#2A3B34] text-[#FAF8F4]',
                        'bg-[#2E3845] text-[#FAF8F4]',
                        'bg-[#5D5246] text-[#FAF8F4]',
                      ];
                      const cloth = clothColors[idx % clothColors.length];
                      const isActive = activeBook?.id === b.id;
                      return (
                        <motion.button
                          key={b.id}
                          whileHover={{ y: -8, rotate: -1.5 }}
                          whileTap={{ scale: 0.96 }}
                          animate={{
                            y: isActive ? -12 : 0,
                            rotate: isActive ? -1 : 0,
                          }}
                          transition={{ type: 'spring', stiffness: 340, damping: 22 }}
                          onClick={() => setSelectedBookId(b.id)}
                          className="group relative flex-shrink-0 w-[108px] text-left"
                        >
                          <div
                            className={`${cloth} h-[132px] p-3 flex flex-col justify-between relative shadow-[4px_6px_14px_rgba(26,25,24,0.22)] border-l-[5px] border-black/30 ${
                              isActive ? 'ring-1 ring-[#1A1918] ring-offset-2 ring-offset-[#EFEBE2]' : ''
                            }`}
                          >
                            {/* Subtle cloth-bound horizontal foil bands */}
                            <div className="flex items-start justify-between">
                              <span className="opacity-75">{renderBookIcon(b.slug)}</span>
                              {b.isDisplayBook && (
                                <span className="text-[7px] uppercase tracking-[0.14em] px-1 py-0.5 bg-[#FAF8F4] text-[#1A1918] font-semibold">
                                  Display
                                </span>
                              )}
                            </div>

                            <div>
                              <p className="font-serif text-[13px] leading-tight line-clamp-2">{b.title}</p>
                              <div className="mt-2 pt-1.5 border-t border-white/20 flex items-center justify-between text-[9px] uppercase tracking-[0.1em] opacity-75">
                                <span>{b.pageCount}p</span>
                                <span>{b.isPublic ? 'Pub' : 'Priv'}</span>
                              </div>
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Open Active Volume View */}
                <AnimatePresence mode="wait">
                {activeBook && (
                  <motion.div
                    key={activeBook.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24 }}
                    className="p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E6E1D7]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-serif text-lg text-[#1A1918] truncate">{activeBook.title}</h3>
                          <span className="text-[9px] uppercase tracking-[0.14em] text-[#787268]">
                            {activeBook.pageCount} {activeBook.pageCount === 1 ? 'page' : 'pages'}
                          </span>
                        </div>
                        {activeBook.description && (
                          <p className="text-xs font-serif italic text-[#6E6A63] mt-0.5">{activeBook.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {activeBook.pages.length > 0 && (
                          <button
                            onClick={() => setReadingBook({ bookId: activeBook.id, initialIndex: 0 })}
                            className="px-3 py-1.5 text-[9px] uppercase tracking-[0.14em] bg-[#1A1918] text-[#FAF8F4] border border-[#1A1918] hover:bg-[#33312E] flex items-center gap-1 transition-colors"
                          >
                            <BookOpen size={11} />
                            Read
                          </button>
                        )}
                        <button
                          onClick={() => handleSetDisplayBook(activeBook.id)}
                          className={`px-3 py-1.5 text-[9px] uppercase tracking-[0.14em] border transition-colors ${
                            activeBook.isDisplayBook
                              ? 'bg-[#1A1918] text-[#FAF8F4] border-[#1A1918]'
                              : 'bg-white text-[#1A1918] border-[#CFC9BC] hover:bg-[#EFEBE2]'
                          }`}
                        >
                          {activeBook.isDisplayBook ? 'Display Book' : 'Set Display'}
                        </button>
                      </div>
                    </div>

                    {activeBook.pages.length === 0 ? (
                      <div className="py-10 text-center border border-dashed border-[#CFC9BC] bg-white/50">
                        <BookOpen size={24} strokeWidth={1.3} className="mx-auto mb-2 text-[#8B8478]" />
                        <p className="text-sm font-serif text-[#4E4A44]">This volume is still blank.</p>
                        <button
                          onClick={() => setShowUploadModal(true)}
                          className="mt-3 px-4 py-2 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em]"
                        >
                          Write First Page
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3.5">
                        {activeBook.pages.map((p: any, idx: number) => {
                          const cover = p.collagePhotos?.[0] || p.photoUrl;
                          return (
                            <article
                              key={p.id}
                              onClick={() => setReadingBook({ bookId: activeBook.id, initialIndex: idx })}
                              className="bg-white border border-[#DDD7CB] shadow-sm overflow-hidden flex flex-col cursor-pointer hover:border-[#1A1918] transition-colors"
                            >
                              <div className="relative aspect-[3/4] bg-[#ECE8E0]">
                                <img src={cover} alt={p.caption || 'Page'} className="w-full h-full object-cover" />
                                <motion.button
                                  whileTap={{ scale: 0.88, rotate: -6 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTogglePageVisibility(p.id, p.isPublic);
                                  }}
                                  className="absolute top-2 right-2 px-2 py-0.5 bg-[#FAF8F4]/95 border border-[#CFC9BC] text-[#1A1918] text-[9px] uppercase tracking-[0.12em] flex items-center gap-1 hover:bg-[#1A1918] hover:text-[#FAF8F4] transition-colors"
                                  title="Toggle Public / Private"
                                >
                                  {p.isPublic ? <Globe size={9} /> : <Lock size={9} />}
                                  {p.isPublic ? 'Public' : 'Private'}
                                </motion.button>
                                <span className="absolute bottom-2 left-2 px-1.5 py-0.5 bg-[#1A1918]/75 text-[#FAF8F4] text-[9px] uppercase tracking-[0.12em]">
                                  p. {String(p.pageNumber || 1).padStart(2, '0')}
                                </span>
                              </div>
                              <div className="px-3 py-2.5 border-t border-[#EBE6DC]">
                                <p className="text-[12px] font-serif text-[#1A1918] truncate">
                                  {p.caption || (p.pageType === 'daily' ? 'Daily Page' : 'Moment')}
                                </p>
                                <p className="text-[9px] uppercase tracking-[0.12em] text-[#8B8478] mt-0.5">
                                  {p.pageType === 'daily' ? 'Daily Page' : 'Moment'} · {p.mood || 'reflective'}
                                </p>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                )}
                </AnimatePresence>
              </section>

              {/* Editorial Hairline Settings Ledger */}
              <section className="bg-[#FAF8F4] border border-[#DDD7CB] divide-y divide-[#E6E1D7]">
                <button
                  onClick={openEditProfile}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left text-sm font-serif text-[#1A1918] hover:bg-[#EFEBE2] transition-colors"
                >
                  <span>Edit Frontpage</span>
                  <ChevronRight size={15} className="text-[#787268]" />
                </button>
                <button
                  onClick={() => setActiveModal('privacy')}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left text-sm font-serif text-[#1A1918] hover:bg-[#EFEBE2] transition-colors"
                >
                  <span>Privacy Settings</span>
                  <ChevronRight size={15} className="text-[#787268]" />
                </button>
                <button
                  onClick={() => setActiveModal('notifications')}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left text-sm font-serif text-[#1A1918] hover:bg-[#EFEBE2] transition-colors"
                >
                  <span>Notifications</span>
                  <ChevronRight size={15} className="text-[#787268]" />
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left text-sm font-serif text-[#7A2323] hover:bg-[#F5EBEB] transition-colors"
                >
                  <span>Sign Out</span>
                  <ChevronRight size={15} className="text-[#7A2323]/60" />
                </button>
              </section>
            </div>
          </div>
        )}
      </div>

      {/* Floating Pill Bottom Navigation (minimal archival charcoal & paper) */}
      <nav className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-28px)] max-w-[400px] bg-[#1A1918]/95 backdrop-blur-md border border-[#33312E] rounded-full shadow-[0_12px_32px_rgba(26,25,24,0.3)] px-2.5 py-1.5">
        <div className="flex items-center justify-around h-12 relative">
          {([
            { id: 'feed', label: 'Pages', Icon: Home },
            { id: 'discover', label: 'Discover', Icon: Compass },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => navigateToView(id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-full transition-colors ${
                currentView === id ? 'text-[#FAF8F4]' : 'text-[#A6A096] hover:text-[#FAF8F4]'
              }`}
            >
              {currentView === id && (
                <motion.span
                  layoutId="nav-active-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 bg-white/15 rounded-full"
                />
              )}
              <Icon size={18} className="relative z-10" />
              <span className="text-[9px] uppercase tracking-[0.08em] relative z-10">{label}</span>
            </button>
          ))}

          <motion.button
            whileTap={{ scale: 0.88, rotate: 90 }}
            whileHover={{ scale: 1.07 }}
            onClick={() => setShowUploadModal(true)}
            className="w-10 h-10 bg-[#FAF8F4] text-[#1A1918] rounded-full flex items-center justify-center shadow flex-shrink-0"
            title="Open mood canvas studio"
          >
            <Plus size={20} strokeWidth={2.2} />
          </motion.button>

          {([
            { id: 'messages', label: 'Chat', Icon: MessageCircle },
            { id: 'frontpage', label: 'Books', Icon: BookOpen },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => navigateToView(id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-full transition-colors ${
                currentView === id ? 'text-[#FAF8F4]' : 'text-[#A6A096] hover:text-[#FAF8F4]'
              }`}
            >
              {currentView === id && (
                <motion.span
                  layoutId="nav-active-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 bg-white/15 rounded-full"
                />
              )}
              <Icon size={18} className="relative z-10" />
              <span className="text-[9px] uppercase tracking-[0.08em] relative z-10">{label}</span>
              {id === 'messages' && matchesCount > 0 && (
                <div className="absolute top-1 right-2.5 w-1.5 h-1.5 bg-[#FAF8F4] rounded-full z-10" />
              )}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
