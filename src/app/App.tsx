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
} from 'lucide-react';
import { Onboarding, UserProfile } from './components/onboarding';
import { Discovery } from './components/discovery';
import { Feed } from './components/feed';
import { Messages } from './components/messages';
import { CreateGlimpseModal } from './components/CreateGlimpseModal';
import { PublicBooksModal } from './components/PublicBooksModal';
import { TokenManager } from '../services/api';
import api from '../services/api';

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
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // Modals
  const [activeModal, setActiveModal] = useState<'edit' | 'privacy' | 'notifications' | 'newBook' | null>(null);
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
  }, [hasCompletedOnboarding, currentView, showUploadModal, activeModal]);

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
      const formData = new FormData();
      formData.append('file', file);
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
        v3.3
      </div>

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
      {activeModal && (
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#FFFDF8] border border-amber-200 rounded-3xl shadow-2xl w-full max-w-md p-6 relative max-h-[90vh] overflow-y-auto">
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
          </div>
        </div>
      )}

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
          <div className="h-full bg-[#FBF6EE] overflow-y-auto">
            <div className="max-w-2xl mx-auto p-4 sm:p-6 pb-28 space-y-6">
              {/* FRONTPAGE CARD (your cover, bio, interests & photos) */}
              <div className="bg-[#FFFDF8] border border-amber-200/90 rounded-3xl p-6 shadow-md relative overflow-hidden">
                <div className="absolute left-0 top-0 bottom-0 w-2 bg-gradient-to-b from-amber-500 via-orange-400 to-rose-400" />
                <div className="pl-2">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-700 mb-3">
                    Frontpage
                  </p>
                  <div className="flex items-start gap-4 mb-5">
                    <img
                      src={userProfile.photos[0] || `https://i.pravatar.cc/150?u=${userProfile.id}`}
                      alt={userProfile.name}
                      className="w-24 h-24 rounded-2xl object-cover border-2 border-amber-200 shadow-sm"
                    />
                    <div className="flex-1 min-w-0">
                      <h1 className="text-3xl font-serif font-bold text-stone-900 mb-1 truncate">
                        {userProfile.name}
                        {settings.showAge ? `, ${userProfile.age}` : ''}
                      </h1>
                      <p className="text-stone-600 font-serif italic text-sm">
                        {userProfile.bio || 'No Frontpage note yet — tap Edit Frontpage below.'}
                      </p>
                    </div>
                  </div>

                  {/* Frontpage Book ISBN & Scannable QR Card */}
                  {userIsbn && (
                    <div className="mb-5 bg-[#FAF8F4] border border-[#CFC9BC] p-3.5 flex items-center gap-3.5">
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=4&color=1A1918&bgcolor=FAF8F4&data=${encodeURIComponent(`${typeof window !== 'undefined' ? window.location.origin : 'https://tremble-full-app.vercel.app'}/?isbn=${userIsbn}`)}`}
                        alt="Book ISBN QR Code"
                        className="w-16 h-16 border border-[#DDD7CB] bg-[#FAF8F4] flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-[9px] uppercase tracking-[0.16em] text-[#787268]">Personal Book ISBN</p>
                        <p className="font-mono text-xs sm:text-sm text-[#1A1918] font-semibold truncate mt-0.5">
                          {userIsbn}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={handleCopyIsbn}
                            className="h-7 px-2.5 border border-[#CFC9BC] bg-white text-[#1A1918] text-[9px] uppercase tracking-[0.12em] flex items-center gap-1 hover:bg-[#EAE5DA]"
                          >
                            {copiedIsbn ? <Check size={11} /> : <Copy size={11} />}
                            {copiedIsbn ? 'Copied' : 'Copy Link'}
                          </button>
                          <button
                            onClick={handleShareIsbn}
                            className="h-7 px-2.5 bg-[#1A1918] text-[#FAF8F4] text-[9px] uppercase tracking-[0.12em] flex items-center gap-1 hover:bg-[#33312E]"
                          >
                            <Share2 size={11} />
                            Share
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Interests */}
                  <div className="flex flex-wrap gap-2 mb-5">
                    {userProfile.interests.length > 0 ? (
                      userProfile.interests.map((interest) => (
                        <span
                          key={interest}
                          className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-medium"
                        >
                          {interest}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-stone-400">No interests added yet.</span>
                    )}
                  </div>

                  {/* Frontpage Cover Photos */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h2 className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
                        Frontpage Photos ({userProfile.photos.length})
                      </h2>
                      <label className="text-xs font-semibold text-amber-700 cursor-pointer flex items-center gap-1">
                        <ImagePlus size={14} />
                        {uploadingPhoto ? 'Uploading...' : 'Add Photo'}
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
                    <div className="grid grid-cols-3 gap-2.5">
                      {userProfile.photos.map((photo, i) => (
                        <div key={i} className="relative group aspect-square rounded-2xl overflow-hidden bg-stone-100">
                          <img src={photo} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
                          <button
                            onClick={() => handleRemoveProfilePhoto(i)}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                      <label className="aspect-square rounded-2xl border-2 border-dashed border-amber-300 text-amber-700 flex flex-col items-center justify-center cursor-pointer hover:bg-amber-50 transition-colors">
                        <ImagePlus size={22} />
                        <span className="text-[11px] font-medium mt-1">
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
              </div>

              {/* MY BOOKS SHELF (Journal, Travel Book, Pattern Book, + New Book) */}
              <div className="bg-[#FFFDF8] border border-amber-200/90 rounded-3xl p-5 shadow-md space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-serif font-bold text-stone-900">My Books</h2>
                    <p className="text-xs text-stone-500">Journal, Travel Book, Pattern Book & custom shelves</p>
                  </div>
                  <button
                    onClick={() => setActiveModal('newBook')}
                    className="px-3 py-1.5 rounded-full bg-stone-900 text-white text-xs font-semibold flex items-center gap-1 hover:bg-stone-800"
                  >
                    <Plus size={14} />
                    New Book
                  </button>
                </div>

                {/* Book Tabs */}
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {books.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => setSelectedBookId(b.id)}
                      className={`flex-shrink-0 px-3.5 py-2 border text-[11px] uppercase tracking-[0.1em] flex items-center gap-1.5 transition-colors ${
                        activeBook?.id === b.id
                          ? 'bg-[#1A1918] text-[#FAF8F4] border-[#1A1918]'
                          : 'bg-white text-[#4E4A44] border-[#CFC9BC] hover:bg-[#EFEBE2]'
                      }`}
                    >
                      {renderBookIcon(b.slug)}
                      {b.title} ({b.pageCount})
                    </button>
                  ))}
                </div>

                {/* Active Book Pages */}
                {activeBook && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      {activeBook.description ? (
                        <p className="text-xs text-[#6E6A63] italic font-serif truncate">{activeBook.description}</p>
                      ) : (
                        <span />
                      )}
                      <button
                        onClick={() => handleSetDisplayBook(activeBook.id)}
                        className={`flex-shrink-0 px-3 py-1 text-[10px] uppercase tracking-[0.12em] border transition-colors ${
                          activeBook.isDisplayBook
                            ? 'bg-[#1A1918] text-[#FAF8F4] border-[#1A1918]'
                            : 'bg-white text-[#4E4A44] border-[#CFC9BC] hover:bg-[#EFEBE2]'
                        }`}
                      >
                        {activeBook.isDisplayBook ? 'Display Book' : 'Set as Display Book'}
                      </button>
                    </div>
                    {activeBook.pages.length === 0 ? (
                      <div className="text-center py-8 bg-amber-50/50 rounded-2xl border border-dashed border-amber-200">
                        <p className="text-sm text-stone-500">No pages in {activeBook.title} yet.</p>
                        <button
                          onClick={() => setShowUploadModal(true)}
                          className="mt-3 px-4 py-2 rounded-full bg-amber-600 text-white text-xs font-semibold"
                        >
                          Write First Page
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        {activeBook.pages.map((p: any) => {
                          const cover = p.collagePhotos?.[0] || p.photoUrl;
                          return (
                            <div
                              key={p.id}
                              className="bg-white rounded-2xl border border-amber-200/80 overflow-hidden shadow-sm flex flex-col"
                            >
                              <div className="relative aspect-[3/4] bg-stone-100">
                                <img src={cover} alt={p.caption || 'Page'} className="w-full h-full object-cover" />
                                <button
                                  onClick={() => handleTogglePageVisibility(p.id, p.isPublic)}
                                  className={`absolute top-2 right-2 px-2 py-1 rounded-full text-[10px] font-semibold flex items-center gap-1 shadow ${
                                    p.isPublic ? 'bg-emerald-600 text-white' : 'bg-stone-800 text-white'
                                  }`}
                                  title="Toggle Public / Private"
                                >
                                  {p.isPublic ? <Globe size={10} /> : <Lock size={10} />}
                                  {p.isPublic ? 'Public' : 'Private'}
                                </button>
                                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px]">
                                  #{p.pageNumber}
                                </span>
                              </div>
                              <div className="p-2.5">
                                <p className="text-xs font-serif text-stone-800 truncate">
                                  {p.caption || (p.pageType === 'daily' ? 'Daily Page' : 'Special Moment')}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#FFFDF8] border border-amber-200/80 rounded-2xl p-4 text-center shadow-sm">
                  <div className="text-2xl font-serif font-bold text-stone-900">{books.length}</div>
                  <div className="text-xs text-stone-500 mt-0.5">Books</div>
                </div>
                <div className="bg-[#FFFDF8] border border-amber-200/80 rounded-2xl p-4 text-center shadow-sm">
                  <div className="text-2xl font-serif font-bold text-amber-700">{likes.length + superLikes.length}</div>
                  <div className="text-xs text-stone-500 mt-0.5">Likes</div>
                </div>
                <div className="bg-[#FFFDF8] border border-amber-200/80 rounded-2xl p-4 text-center shadow-sm">
                  <div className="text-2xl font-serif font-bold text-rose-600">{matchesCount}</div>
                  <div className="text-xs text-stone-500 mt-0.5">Partners</div>
                </div>
              </div>

              {/* Settings */}
              <div className="bg-[#FFFDF8] border border-amber-200/90 rounded-3xl p-5 shadow-md space-y-3">
                <h2 className="text-base font-serif font-bold text-stone-900">Settings</h2>
                <button
                  onClick={openEditProfile}
                  className="w-full py-3 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-stone-800 text-left text-sm font-medium transition-colors"
                >
                  Edit Frontpage
                </button>
                <button
                  onClick={() => setActiveModal('privacy')}
                  className="w-full py-3 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-stone-800 text-left text-sm font-medium transition-colors"
                >
                  Privacy Settings
                </button>
                <button
                  onClick={() => setActiveModal('notifications')}
                  className="w-full py-3 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-stone-800 text-left text-sm font-medium transition-colors"
                >
                  Notifications
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full py-3 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-medium text-left text-sm transition-colors"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Pill Bottom Navigation (minimal archival charcoal & paper) */}
      <nav className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-28px)] max-w-[400px] bg-[#1A1918]/95 backdrop-blur-md border border-[#33312E] rounded-full shadow-[0_12px_32px_rgba(26,25,24,0.3)] px-2.5 py-1.5">
        <div className="flex items-center justify-around h-12 relative">
          <button
            onClick={() => navigateToView('feed')}
            className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-full transition-colors ${
              currentView === 'feed' ? 'text-[#FAF8F4] bg-white/15' : 'text-[#A6A096] hover:text-[#FAF8F4]'
            }`}
          >
            <Home size={18} />
            <span className="text-[9px] uppercase tracking-[0.08em]">Pages</span>
          </button>

          <button
            onClick={() => navigateToView('discover')}
            className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-full transition-colors ${
              currentView === 'discover' ? 'text-[#FAF8F4] bg-white/15' : 'text-[#A6A096] hover:text-[#FAF8F4]'
            }`}
          >
            <Compass size={18} />
            <span className="text-[9px] uppercase tracking-[0.08em]">Discover</span>
          </button>

          <button
            onClick={() => setShowUploadModal(true)}
            className="w-10 h-10 bg-[#FAF8F4] text-[#1A1918] rounded-full flex items-center justify-center shadow hover:scale-105 transition-transform flex-shrink-0"
            title="Write a new page"
          >
            <Plus size={20} strokeWidth={2.2} />
          </button>

          <button
            onClick={() => navigateToView('messages')}
            className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-full transition-colors relative ${
              currentView === 'messages' ? 'text-[#FAF8F4] bg-white/15' : 'text-[#A6A096] hover:text-[#FAF8F4]'
            }`}
          >
            <MessageCircle size={18} />
            <span className="text-[9px] uppercase tracking-[0.08em]">Chat</span>
            {matchesCount > 0 && (
              <div className="absolute top-1 right-2.5 w-1.5 h-1.5 bg-[#FAF8F4] rounded-full" />
            )}
          </button>

          <button
            onClick={() => navigateToView('frontpage')}
            className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-full transition-colors ${
              currentView === 'frontpage' ? 'text-[#FAF8F4] bg-white/15' : 'text-[#A6A096] hover:text-[#FAF8F4]'
            }`}
          >
            <BookOpen size={18} />
            <span className="text-[9px] uppercase tracking-[0.08em]">Books</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
