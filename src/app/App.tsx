import { useState, useEffect } from 'react';
import { Home, Compass, MessageCircle, User, PlusCircle, X, Check, ImagePlus, Trash2 } from 'lucide-react';
import { Onboarding, UserProfile } from './components/onboarding';
import { Discovery } from './components/discovery';
import { Feed } from './components/feed';
import { Messages } from './components/messages';
import { CreateGlimpseModal } from './components/CreateGlimpseModal';
import { TokenManager } from '../services/api';
import api from '../services/api';

type View = 'feed' | 'discover' | 'messages' | 'profile';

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
  const [currentView, setCurrentView] = useState<View>('feed');
  const [likes, setLikes] = useState<any[]>([]);
  const [passes, setPasses] = useState<any[]>([]);
  const [superLikes, setSuperLikes] = useState<any[]>([]);
  const [matchesCount, setMatchesCount] = useState(0);
  const [myGlimpses, setMyGlimpses] = useState<any[]>([]);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // Settings / Edit Profile modals
  const [activeModal, setActiveModal] = useState<'edit' | 'privacy' | 'notifications' | null>(null);
  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const [editName, setEditName] = useState('');
  const [editAge, setEditAge] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editInterests, setEditInterests] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  const fetchMatchesCount = async () => {
    try {
      const res = await api.matches.getMatches();
      if (res.success && Array.isArray(res.data)) {
        setMatchesCount(res.data.length);
      }
    } catch {
      // keep existing count
    }
  };

  const fetchMyGlimpses = async () => {
    try {
      const res = await api.glimpses.getMy();
      if (res.success && Array.isArray(res.data)) {
        setMyGlimpses(res.data);
      }
    } catch {
      // keep existing glimpses
    }
  };

  // Load real session & profile from backend on mount (persisted in localStorage)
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
            setHasCompletedOnboarding(true);
            fetchMatchesCount();
            fetchMyGlimpses();
          } else {
            // Token expired or invalid
            TokenManager.removeToken();
          }
        } catch {
          // Network blip: keep user logged in instead of forcing logout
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

  const handleOnboardingComplete = (profile: UserProfile) => {
    setUserProfile(profile);
    setHasCompletedOnboarding(true);
    fetchMatchesCount();
    fetchMyGlimpses();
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
    setMyGlimpses([]);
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
      } else {
        alert(saveRes.error || 'Failed to save photo to profile');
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
      });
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
        setSaveMessage(res.error || 'Could not save profile');
      }
    } catch {
      setSaveMessage('Network error while saving');
    } finally {
      setSavingProfile(false);
    }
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
      <div className="h-screen flex items-center justify-center bg-gradient-to-br from-pink-50 via-purple-50 to-blue-50">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  if (!hasCompletedOnboarding || !userProfile) {
    return <Onboarding onComplete={handleOnboardingComplete} />;
  }

  return (
    <div className="h-dvh h-screen flex flex-col relative overflow-hidden">
      {/* Version Badge */}
      <div className="absolute top-2 left-2 z-[100] bg-black/50 text-white text-[10px] px-2 py-1 rounded-full pointer-events-none">
        v1.1.0
      </div>

      {/* Upload Modal */}
      {showUploadModal && (
        <CreateGlimpseModal
          onClose={() => setShowUploadModal(false)}
          onSuccess={() => {
            setShowUploadModal(false);
            setFeedRefreshKey((k) => k + 1);
            fetchMyGlimpses();
            setCurrentView('feed');
          }}
        />
      )}

      {/* Edit Profile / Privacy / Notifications Modals */}
      {activeModal && (
        <div className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 relative">
            <button
              onClick={() => setActiveModal(null)}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-gray-100"
            >
              <X size={20} />
            </button>

            {activeModal === 'edit' && (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-gray-900">Edit Profile</h2>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase">Name</label>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase">Age</label>
                  <input
                    type="number"
                    min={18}
                    max={120}
                    value={editAge}
                    onChange={(e) => setEditAge(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase">Bio</label>
                  <textarea
                    rows={3}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    className="w-full mt-1 px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase">Interests (comma separated)</label>
                  <input
                    value={editInterests}
                    onChange={(e) => setEditInterests(e.target.value)}
                    placeholder="Photography, Music, Travel"
                    className="w-full mt-1 px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase block mb-2">Photos</label>
                  <div className="grid grid-cols-4 gap-2">
                    {(userProfile.photos || []).map((photo, i) => (
                      <div key={i} className="relative aspect-square rounded-xl overflow-hidden bg-gray-100">
                        <img src={photo} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => handleRemoveProfilePhoto(i)}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-red-600"
                          title="Remove photo"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                    <label className="aspect-square rounded-xl border-2 border-dashed border-purple-300 text-purple-600 flex flex-col items-center justify-center cursor-pointer hover:bg-purple-50 transition-colors">
                      <ImagePlus size={18} />
                      <span className="text-[10px] mt-1 font-medium">{uploadingPhoto ? '...' : 'Add'}</span>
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
                {saveMessage && (
                  <p className="text-sm font-medium text-purple-600 flex items-center gap-1">
                    {saveMessage === 'Saved!' && <Check size={16} />}
                    {saveMessage}
                  </p>
                )}
                <button
                  onClick={handleSaveProfile}
                  disabled={savingProfile}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white font-semibold disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}

            {activeModal === 'privacy' && (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-gray-900">Privacy Settings</h2>
                <label className="flex items-center justify-between p-3 rounded-xl bg-gray-50 cursor-pointer">
                  <span className="text-gray-800">Private profile</span>
                  <input
                    type="checkbox"
                    checked={settings.privateProfile}
                    onChange={() => toggleSetting('privateProfile')}
                    className="w-5 h-5 accent-purple-600"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-gray-50 cursor-pointer">
                  <span className="text-gray-800">Show my age</span>
                  <input
                    type="checkbox"
                    checked={settings.showAge}
                    onChange={() => toggleSetting('showAge')}
                    className="w-5 h-5 accent-purple-600"
                  />
                </label>
              </div>
            )}

            {activeModal === 'notifications' && (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-gray-900">Notifications</h2>
                <label className="flex items-center justify-between p-3 rounded-xl bg-gray-50 cursor-pointer">
                  <span className="text-gray-800">New matches</span>
                  <input
                    type="checkbox"
                    checked={settings.notifyMatches}
                    onChange={() => toggleSetting('notifyMatches')}
                    className="w-5 h-5 accent-purple-600"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-gray-50 cursor-pointer">
                  <span className="text-gray-800">New messages</span>
                  <input
                    type="checkbox"
                    checked={settings.notifyMessages}
                    onChange={() => toggleSetting('notifyMessages')}
                    className="w-5 h-5 accent-purple-600"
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
        {currentView === 'messages' && (
          <Messages currentUserId={userProfile.id} />
        )}
        {currentView === 'profile' && (
          <div className="h-full bg-gradient-to-br from-pink-50 via-purple-50 to-blue-50 overflow-y-auto">
            <div className="max-w-2xl mx-auto p-6 pb-24 space-y-6">
              {/* Profile Header */}
              <div className="bg-white rounded-3xl p-6 shadow-lg">
                <div className="flex items-start gap-4 mb-6">
                  <img
                    src={userProfile.photos[0] || `https://i.pravatar.cc/150?u=${userProfile.id}`}
                    alt={userProfile.name}
                    className="w-24 h-24 rounded-2xl object-cover"
                  />
                  <div className="flex-1">
                    <h1 className="text-3xl font-bold bg-gradient-to-r from-pink-600 to-purple-600 bg-clip-text text-transparent mb-1">
                      {userProfile.name}{settings.showAge ? `, ${userProfile.age}` : ''}
                    </h1>
                    <p className="text-gray-600">{userProfile.bio || 'No bio yet — tap Edit Profile to add one.'}</p>
                  </div>
                </div>

                {/* Interests */}
                <div className="mb-6">
                  <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
                    Interests
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {userProfile.interests.length > 0 ? userProfile.interests.map((interest) => (
                      <span
                        key={interest}
                        className="px-4 py-2 rounded-full bg-gradient-to-r from-pink-100 to-purple-100 text-purple-700"
                      >
                        {interest}
                      </span>
                    )) : (
                      <span className="text-sm text-gray-400">No interests added yet.</span>
                    )}
                  </div>
                </div>

                {/* Photos Grid (always supports adding & removing more photos) */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">
                      Photos ({userProfile.photos.length})
                    </h2>
                    <label className="text-xs font-semibold text-purple-600 hover:text-purple-700 cursor-pointer flex items-center gap-1">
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
                  <div className="grid grid-cols-3 gap-3">
                    {userProfile.photos.map((photo, i) => (
                      <div key={i} className="relative group aspect-square rounded-2xl overflow-hidden bg-gray-100">
                        <img
                          src={photo}
                          alt={`Photo ${i + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          onClick={() => handleRemoveProfilePhoto(i)}
                          title="Remove photo"
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <label className="aspect-square rounded-2xl border-2 border-dashed border-purple-300 text-purple-600 flex flex-col items-center justify-center cursor-pointer hover:bg-purple-50 transition-colors">
                      <ImagePlus size={24} />
                      <span className="text-xs font-medium mt-1">{uploadingPhoto ? 'Uploading...' : 'Add Photo'}</span>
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
                {/* My Glimpses Grid */}
                <div className="mt-6">
                  <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
                    My Glimpses ({myGlimpses.length})
                  </h2>
                  {myGlimpses.length > 0 ? (
                    <div className="grid grid-cols-3 gap-3">
                      {myGlimpses.map((g: any) => (
                        <div key={g.id} className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-gray-100">
                          {g.photo_url || g.media_url ? (
                            <img
                              src={g.photo_url || g.media_url}
                              alt={g.caption || 'Glimpse'}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center p-2 text-center text-xs text-gray-500">
                              {g.caption || 'Glimpse'}
                            </div>
                          )}
                          {g.caption && (
                            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent p-2">
                              <p className="text-[11px] text-white truncate">{g.caption}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400">No glimpses uploaded yet — tap + below to post one.</p>
                  )}
                </div>
              </div>

              {/* Stats (live data, no hardcoded dummy counts) */}
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl p-4 text-center shadow-lg">
                  <div className="text-3xl font-bold bg-gradient-to-r from-pink-600 to-purple-600 bg-clip-text text-transparent">
                    {likes.length}
                  </div>
                  <div className="text-sm text-gray-600 mt-1">Likes</div>
                </div>
                <div className="bg-white rounded-2xl p-4 text-center shadow-lg">
                  <div className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                    {superLikes.length}
                  </div>
                  <div className="text-sm text-gray-600 mt-1">Super Likes</div>
                </div>
                <div className="bg-white rounded-2xl p-4 text-center shadow-lg">
                  <div className="text-3xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">
                    {matchesCount}
                  </div>
                  <div className="text-sm text-gray-600 mt-1">Matches</div>
                </div>
              </div>

              {/* Settings (all buttons wired) */}
              <div className="bg-white rounded-2xl p-6 shadow-lg space-y-4">
                <h2 className="text-lg font-bold text-gray-900">Settings</h2>
                <button
                  onClick={openEditProfile}
                  className="w-full py-3 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-left transition-colors"
                >
                  Edit Profile
                </button>
                <button
                  onClick={() => setActiveModal('privacy')}
                  className="w-full py-3 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-left transition-colors"
                >
                  Privacy Settings
                </button>
                <button
                  onClick={() => setActiveModal('notifications')}
                  className="w-full py-3 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-left transition-colors"
                >
                  Notifications
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full py-3 px-4 rounded-xl bg-red-100 hover:bg-red-200 text-red-700 font-medium text-left transition-colors"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Navigation */}
      <nav className="shrink-0 relative z-50 bg-white border-t border-gray-200 safe-bottom">
        <div className="flex items-center justify-around h-16 max-w-2xl mx-auto px-4 relative">
          <button
            onClick={() => setCurrentView('feed')}
            className={`flex flex-col items-center justify-center gap-1 p-2 transition-colors ${currentView === 'feed' ? 'text-purple-600' : 'text-gray-400'}`}
          >
            <Home size={24} fill={currentView === 'feed' ? 'currentColor' : 'none'} />
            <span className="text-xs font-medium">Feed</span>
          </button>

          <button
            onClick={() => setCurrentView('discover')}
            className={`flex flex-col items-center justify-center gap-1 p-2 transition-colors ${currentView === 'discover' ? 'text-purple-600' : 'text-gray-400'}`}
          >
            <Compass size={24} fill={currentView === 'discover' ? 'currentColor' : 'none'} />
            <span className="text-xs font-medium">Discover</span>
          </button>

          {/* ADD BUTTON (Middle) */}
          <div className="relative -top-5">
            <button
              onClick={() => setShowUploadModal(true)}
              className="w-14 h-14 bg-gradient-to-r from-pink-500 to-purple-600 rounded-full flex items-center justify-center text-white shadow-lg shadow-purple-500/40 hover:scale-105 transition-transform"
            >
              <PlusCircle size={28} />
            </button>
          </div>

          <button
            onClick={() => setCurrentView('messages')}
            className={`flex flex-col items-center justify-center gap-1 p-2 transition-colors relative ${currentView === 'messages' ? 'text-purple-600' : 'text-gray-400'}`}
          >
            <MessageCircle size={24} fill={currentView === 'messages' ? 'currentColor' : 'none'} />
            <span className="text-xs font-medium">Messages</span>
            {matchesCount > 0 && (
              <div className="absolute top-1 right-1 w-2 h-2 bg-pink-500 rounded-full" />
            )}
          </button>

          <button
            onClick={() => setCurrentView('profile')}
            className={`flex flex-col items-center justify-center gap-1 p-2 transition-colors ${currentView === 'profile' ? 'text-purple-600' : 'text-gray-400'}`}
          >
            <User size={24} fill={currentView === 'profile' ? 'currentColor' : 'none'} />
            <span className="text-xs font-medium">Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
