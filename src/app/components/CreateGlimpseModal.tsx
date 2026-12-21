import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Sparkles, X, ImagePlus, Globe, Lock, Loader } from 'lucide-react';
import api from '../../services/api';

interface BookOption {
  id: string;
  title: string;
  slug: string;
  emoji: string;
}

interface CreateGlimpseModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

const DAILY_PROMPTS = [
  { key: 'highlight', question: 'What was the highlight of your day?' },
  { key: 'smile', question: 'What made you smile today?' },
  { key: 'word', question: 'One word or feeling for today?' },
];

async function uploadToMediaEngine(file: File): Promise<string> {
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
  if (!result.success || !result.data?.url) {
    throw new Error(result.error || 'Upload failed');
  }
  return result.data.url;
}

export function CreateGlimpseModal({ onClose, onSuccess }: CreateGlimpseModalProps) {
  const [pageType, setPageType] = useState<'daily' | 'moment'>('daily');
  const [books, setBooks] = useState<BookOption[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [isPublic, setIsPublic] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [caption, setCaption] = useState('');
  const [mood, setMood] = useState('reflective');
  const [answers, setAnswers] = useState<Record<string, string>>({
    highlight: '',
    smile: '',
    word: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.books.getMy().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setBooks(res.data);
        const journal = res.data.find((b: any) => b.slug === 'journal') || res.data[0];
        if (journal) setSelectedBookId(journal.id);
      }
    });
  }, []);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const maxPhotos = pageType === 'daily' ? 4 : 1;
    const remaining = maxPhotos - photos.length;
    if (remaining <= 0) return;

    setUploadingPhoto(true);
    setError('');
    try {
      const picked = Array.from(files).slice(0, remaining);
      const urls: string[] = [];
      for (const f of picked) {
        const url = await uploadToMediaEngine(f);
        urls.push(url);
      }
      setPhotos((prev) => [...prev, ...urls].slice(0, maxPhotos));
    } catch (e: any) {
      setError(e?.message || 'Could not upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async () => {
    if (photos.length === 0) {
      setError('Add at least 1 photo for your page.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const formattedAnswers =
        pageType === 'daily'
          ? DAILY_PROMPTS.filter((p) => answers[p.key]?.trim()).map((p) => ({
              question: p.question,
              answer: answers[p.key].trim(),
            }))
          : [];

      const res = await api.glimpses.createPage({
        pageType,
        bookId: selectedBookId || null,
        photoUrl: photos[0],
        collagePhotos: photos,
        caption: caption.trim() || (pageType === 'daily' ? formattedAnswers[0]?.answer || 'A page from today' : ''),
        mood,
        answers: formattedAnswers,
        isPublic,
      });

      if (res.success) {
        onSuccess();
        onClose();
      } else {
        setError(res.error || 'Could not save page');
      }
    } catch (e: any) {
      setError(e?.message || 'Could not save page');
    } finally {
      setSaving(false);
    }
  };

  const switchMode = (mode: 'daily' | 'moment') => {
    setPageType(mode);
    setError('');
    if (mode === 'moment' && photos.length > 1) {
      setPhotos([photos[0]]);
    }
    if (mode === 'daily') {
      const journal = books.find((b) => b.slug === 'journal');
      if (journal) setSelectedBookId(journal.id);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
      <div className="bg-[#FFFDF8] border border-amber-200/70 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-amber-200/60 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-serif font-bold text-stone-900">Write a New Page</h2>
            <p className="text-xs text-stone-500">Saved permanently in your book of life</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-amber-100/70 text-stone-600">
            <X size={20} />
          </button>
        </div>

        {/* Mode Switcher (2 Parts of Glimpse) */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-amber-100/60 rounded-2xl">
            <button
              onClick={() => switchMode('daily')}
              className={`py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-all ${
                pageType === 'daily'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <BookOpen size={16} />
              Daily Page
            </button>
            <button
              onClick={() => switchMode('moment')}
              className={`py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-all ${
                pageType === 'moment'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sparkles size={16} />
              Special Moment
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Live Collage Preview + Photo Uploader */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                {pageType === 'daily' ? `Collage Photos (${photos.length}/4)` : 'Moment Photo'}
              </span>
              {photos.length < (pageType === 'daily' ? 4 : 1) && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-800 flex items-center gap-1"
                >
                  <ImagePlus size={14} />
                  {uploadingPhoto ? 'Uploading...' : 'Add Photo'}
                </button>
              )}
            </div>

            {photos.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                className="w-full h-44 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-50 flex flex-col items-center justify-center text-amber-800 transition-colors"
              >
                {uploadingPhoto ? (
                  <Loader className="animate-spin mb-2" size={24} />
                ) : (
                  <ImagePlus size={28} className="mb-2" />
                )}
                <span className="text-sm font-medium">
                  {pageType === 'daily' ? 'Upload up to 4 photos to build your collage' : 'Upload a special moment photo'}
                </span>
              </button>
            ) : (
              <div
                className={`grid gap-1.5 rounded-2xl overflow-hidden bg-stone-100 p-1 ${
                  photos.length === 1
                    ? 'grid-cols-1'
                    : photos.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-2'
                }`}
              >
                {photos.map((url, idx) => (
                  <div
                    key={url + idx}
                    className={`relative rounded-xl overflow-hidden ${
                      photos.length === 3 && idx === 0 ? 'col-span-2 aspect-[16/9]' : 'aspect-square'
                    }`}
                  >
                    <img src={url} alt={`Page photo ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-red-600"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple={pageType === 'daily'}
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {/* Daily Reflective Prompts */}
          {pageType === 'daily' && (
            <div className="space-y-3 bg-amber-50/60 border border-amber-200/60 rounded-2xl p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                End-of-day reflections
              </p>
              {DAILY_PROMPTS.map((p) => (
                <div key={p.key}>
                  <label className="block text-xs font-medium text-stone-700 mb-1">{p.question}</label>
                  <input
                    type="text"
                    value={answers[p.key]}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [p.key]: e.target.value }))}
                    placeholder="Write a short note..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-amber-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Caption / Page Note */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-stone-500 mb-1">
              {pageType === 'daily' ? 'Closing note' : 'Story / Caption'}
            </label>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={pageType === 'daily' ? 'Anything else to remember about today...' : 'Tell the story behind this moment...'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
            />
          </div>

          {/* Book Picker + Mood */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-stone-500 mb-1">
                Save to Book
              </label>
              <select
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-amber-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-stone-500 mb-1">
                Mood
              </label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-amber-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <option value="reflective">Reflective</option>
                <option value="joyful">Joyful</option>
                <option value="vibing">Vibing</option>
                <option value="calm">Calm</option>
                <option value="grateful">Grateful</option>
                <option value="adventurous">Adventurous</option>
              </select>
            </div>
          </div>

          {/* Public / Private Page Toggle */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-stone-100/80">
            <div className="flex items-center gap-2.5">
              {isPublic ? <Globe size={18} className="text-emerald-600" /> : <Lock size={18} className="text-stone-600" />}
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  {isPublic ? 'Public Page' : 'Private Page'}
                </p>
                <p className="text-xs text-stone-500">
                  {isPublic ? 'Appears on the Feed & your public books' : 'Only visible to you in your book'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsPublic((v) => !v)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                isPublic ? 'bg-emerald-600 text-white' : 'bg-stone-700 text-white'
              }`}
            >
              {isPublic ? 'Public' : 'Private'}
            </button>
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}
        </div>

        {/* Footer Action */}
        <div className="px-5 py-4 border-t border-amber-200/60 bg-white">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || uploadingPhoto || photos.length === 0}
            className="w-full py-3 bg-[#1A1918] hover:bg-[#33312E] text-[#FAF8F4] text-[11px] uppercase tracking-[0.14em] font-semibold disabled:opacity-40 flex items-center justify-center gap-2 transition-colors"
          >
            {saving ? (
              <>
                <Loader className="animate-spin" size={18} />
                Binding page into book...
              </>
            ) : (
              <>
                <BookOpen size={18} />
                Save Page ({isPublic ? 'Public' : 'Private'})
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
