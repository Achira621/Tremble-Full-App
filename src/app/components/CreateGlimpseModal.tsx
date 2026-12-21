import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  BookOpen,
  Sparkles,
  X,
  ImagePlus,
  Globe,
  Lock,
  Loader,
  Type,
  Shuffle,
  Undo2,
  Redo2,
  Layers,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  RotateCw,
  Paperclip,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import api from '../../services/api';
import { UndoStack } from '../../utils/undoStack';
import { compressImage } from '../../utils/compressImage';

interface BookOption {
  id: string;
  title: string;
  slug: string;
}

interface CreateGlimpseModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

type FrameStyle = 'clean' | 'polaroid' | 'torn' | 'arch';
type PaperTexture = 'plain' | 'dots' | 'grid' | 'ruled';
type NoteStyle = 'serif' | 'italic' | 'mono';
type NoteBg = 'paper' | 'ink' | 'kraft' | 'none';

interface CanvasItem {
  id: string;
  kind: 'photo' | 'note';
  x: number; // % of canvas width (center)
  y: number; // % of canvas height (center)
  scale: number;
  rotation: number; // degrees
  zIndex: number;
  // Photo
  src?: string;
  aspect?: number; // w / h
  frame?: FrameStyle;
  tape?: boolean;
  // Note
  text?: string;
  noteStyle?: NoteStyle;
  noteBg?: NoteBg;
  promptKey?: string;
}

interface PaperPreset {
  id: string;
  label: string;
  bg: string;
  ink: string;
  swatch: string;
}

const PAPER_PRESETS: PaperPreset[] = [
  { id: 'cotton', label: 'Cotton', bg: '#FAF8F4', ink: '#1A1918', swatch: '#FAF8F4' },
  { id: 'desk', label: 'Linen', bg: '#EFEBE2', ink: '#1A1918', swatch: '#EFEBE2' },
  { id: 'kraft', label: 'Kraft', bg: '#E3D7C3', ink: '#1A1918', swatch: '#E3D7C3' },
  { id: 'sage', label: 'Sage', bg: '#DDE2DC', ink: '#1A1918', swatch: '#DDE2DC' },
  { id: 'slate', label: 'Slate', bg: '#2C3238', ink: '#FAF8F4', swatch: '#2C3238' },
  { id: 'ink', label: 'Ink', bg: '#1A1918', ink: '#FAF8F4', swatch: '#1A1918' },
];

const TEXTURES: { id: PaperTexture; label: string }[] = [
  { id: 'plain', label: 'Plain' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'ruled', label: 'Ruled' },
];

const FRAMES: { id: FrameStyle; label: string }[] = [
  { id: 'clean', label: 'Print' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'torn', label: 'Deckle' },
  { id: 'arch', label: 'Arch' },
];

const DAILY_PROMPTS = [
  { key: 'highlight', question: 'What was the highlight of your day?' },
  { key: 'smile', question: 'What made you smile today?' },
  { key: 'word', question: 'One word or feeling for today?' },
];

const EXPORT_W = 1080;
const EXPORT_H = 1350; // 4:5 editorial page

function getUploadUrl(): string {
  const base = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
  return typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    (!base || base.includes('localhost'))
    ? '/api/media/upload'
    : `${base}/api/media/upload`;
}

async function uploadBlobToMediaEngine(blob: Blob | File, filename = 'canvas.webp'): Promise<string> {
  const formData = new FormData();
  formData.append('file', blob, filename);
  const res = await fetch(getUploadUrl(), { method: 'POST', body: formData });
  const result = await res.json();
  if (!result.success || !result.data?.url) {
    throw new Error(result.error || 'Upload failed');
  }
  return result.data.url;
}

function getImageAspect(src: string): Promise<number> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        const raw = img.naturalWidth / img.naturalHeight;
        resolve(Math.max(0.55, Math.min(1.8, raw)));
      } else {
        resolve(0.8);
      }
    };
    img.onerror = () => resolve(0.8);
    img.src = src;
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

function drawDecklePath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const step = 22;
  const amp = 5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = x; i < x + w; i += step) {
    const jitter = Math.sin(i * 0.13) * amp;
    ctx.lineTo(Math.min(i + step, x + w), y + jitter);
  }
  for (let j = y; j < y + h; j += step) {
    const jitter = Math.cos(j * 0.17) * amp;
    ctx.lineTo(x + w + jitter, Math.min(j + step, y + h));
  }
  for (let i = x + w; i > x; i -= step) {
    const jitter = Math.sin(i * 0.19) * amp;
    ctx.lineTo(Math.max(i - step, x), y + h + jitter);
  }
  for (let j = y + h; j > y; j -= step) {
    const jitter = Math.cos(j * 0.11) * amp;
    ctx.lineTo(x + jitter, Math.max(j - step, y));
  }
  ctx.closePath();
}

function drawArchPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function getPaperPatternStyle(paper: PaperPreset, texture: PaperTexture): React.CSSProperties {
  const isDark = paper.id === 'ink' || paper.id === 'slate';
  const stroke = isDark ? 'rgba(250,248,244,0.12)' : 'rgba(26,25,24,0.09)';
  if (texture === 'dots') {
    return {
      backgroundColor: paper.bg,
      backgroundImage: `radial-gradient(${stroke} 1px, transparent 1px)`,
      backgroundSize: '18px 18px',
    };
  }
  if (texture === 'grid') {
    return {
      backgroundColor: paper.bg,
      backgroundImage: `linear-gradient(${stroke} 1px, transparent 1px), linear-gradient(90deg, ${stroke} 1px, transparent 1px)`,
      backgroundSize: '22px 22px',
    };
  }
  if (texture === 'ruled') {
    return {
      backgroundColor: paper.bg,
      backgroundImage: `linear-gradient(${stroke} 1px, transparent 1px)`,
      backgroundSize: '100% 24px',
    };
  }
  return { backgroundColor: paper.bg };
}

function makeDeckleClipPath(): string {
  return 'polygon(0% 1%, 6% 0%, 13% 1.5%, 22% 0%, 31% 1.2%, 41% 0.2%, 50% 1.4%, 60% 0.1%, 70% 1.3%, 79% 0%, 88% 1.4%, 95% 0.2%, 100% 1%, 99% 12%, 100% 24%, 98.8% 38%, 100% 52%, 98.8% 66%, 100% 80%, 99% 92%, 100% 99%, 92% 100%, 83% 98.6%, 73% 100%, 62% 98.8%, 52% 100%, 42% 98.6%, 32% 100%, 21% 98.7%, 11% 100%, 2% 99%, 0% 98%, 1.2% 86%, 0% 72%, 1.1% 58%, 0% 44%, 1.2% 30%, 0% 15%)';
}

export function CreateGlimpseModal({ onClose, onSuccess }: CreateGlimpseModalProps) {
  const [pageType, setPageType] = useState<'daily' | 'moment'>('daily');
  const [books, setBooks] = useState<BookOption[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [isPublic, setIsPublic] = useState(true);
  const [caption, setCaption] = useState('');
  const [mood, setMood] = useState('reflective');
  const [answers, setAnswers] = useState<Record<string, string>>({
    highlight: '',
    smile: '',
    word: '',
  });

  // Mood Canvas State
  const [items, setItems] = useState<CanvasItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paperId, setPaperId] = useState<string>('cotton');
  const [texture, setTexture] = useState<PaperTexture>('plain');
  const [drawerTab, setDrawerTab] = useState<'none' | 'paper' | 'prompts' | 'details'>('none');
  const [showNoteEditor, setShowNoteEditor] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteStyleDraft, setNoteStyleDraft] = useState<NoteStyle>('serif');
  const [noteBgDraft, setNoteBgDraft] = useState<NoteBg>('paper');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

  // Snap guides during drag
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);

  // Undo / Redo
  const undoRef = useRef(new UndoStack<CanvasItem[]>(40));
  const redoRef = useRef(new UndoStack<CanvasItem[]>(40));
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Upload & Save
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const localObjectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      for (const u of localObjectUrlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
      localObjectUrlsRef.current = [];
    };
  }, []);

  // Active gesture refs
  const gestureRef = useRef<{
    type: 'drag' | 'transform';
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScale: number;
    origRot: number;
    centerX: number;
    centerY: number;
    startDist: number;
    startAngle: number;
    snapshot: CanvasItem[];
  } | null>(null);

  const paper = PAPER_PRESETS.find((p) => p.id === paperId) || PAPER_PRESETS[0];
  const selectedItem = items.find((i) => i.id === selectedId) || null;
  const photoItems = items.filter((i) => i.kind === 'photo');

  useEffect(() => {
    api.books.getMy().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setBooks(res.data);
        const journal = res.data.find((b: any) => b.slug === 'journal') || res.data[0];
        if (journal) setSelectedBookId(journal.id);
      }
    });
  }, []);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(!undoRef.current.isEmpty);
    setCanRedo(!redoRef.current.isEmpty);
  }, []);

  const pushUndo = useCallback(
    (snapshot: CanvasItem[]) => {
      undoRef.current.push(snapshot.map((it) => ({ ...it })));
      redoRef.current.clear();
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  const handleUndo = () => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(items.map((it) => ({ ...it })));
    setItems(prev);
    syncHistoryFlags();
  };

  const handleRedo = () => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(items.map((it) => ({ ...it })));
    setItems(next);
    syncHistoryFlags();
  };

  const nextZ = useCallback(
    (list: CanvasItem[]) => (list.length === 0 ? 1 : Math.max(...list.map((i) => i.zIndex)) + 1),
    []
  );

  // Keep picked photos LOCAL in-browser while composing on the canvas.
  // Only ONE flattened WebP is uploaded on Save Page (~75% storage saved!).
  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const maxPhotos = 6;
    const remaining = maxPhotos - photoItems.length;
    if (remaining <= 0) {
      setError('Up to 6 photos on a mood canvas.');
      return;
    }

    setUploadingPhoto(true);
    setError('');
    try {
      const picked = Array.from(files).slice(0, remaining);
      const added: CanvasItem[] = [];
      for (let i = 0; i < picked.length; i++) {
        const localUrl = URL.createObjectURL(picked[i]);
        localObjectUrlsRef.current.push(localUrl);
        const aspect = await getImageAspect(localUrl);
        const count = photoItems.length + i;
        const offset = (count % 3) * 10 - 10;
        const rot = ((count % 2 === 0 ? -1 : 1) * (3 + (count % 4) * 2.5));
        added.push({
          id: `photo_${Date.now()}_${i}`,
          kind: 'photo',
          src: localUrl,
          aspect,
          x: 50 + offset,
          y: 44 + ((count % 2) * 10 - 5),
          scale: picked.length === 1 && photoItems.length === 0 ? 1.1 : 0.85,
          rotation: photoItems.length === 0 && picked.length === 1 ? -1.5 : rot,
          zIndex: nextZ(items) + i,
          frame: count % 3 === 1 ? 'polaroid' : count % 3 === 2 ? 'torn' : 'clean',
          tape: count % 2 === 1,
        });
      }
      pushUndo(items);
      setItems((prev) => [...prev, ...added]);
      setSelectedId(added[added.length - 1].id);
    } catch (e: any) {
      setError(e?.message || 'Could not load photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Shuffles-inspired organic mood-board auto-arrangement
  const handleShuffleLayout = () => {
    if (items.length === 0) return;
    pushUndo(items);
    const total = items.length;
    const shuffled = [...items].map((it, idx) => {
      if (total === 1) {
        return { ...it, x: 50, y: 48, rotation: (Math.random() - 0.5) * 6, scale: it.kind === 'photo' ? 1.15 : 1 };
      }
      const cols = total <= 2 ? 2 : total <= 4 ? 2 : 3;
      const rows = Math.ceil(total / cols);
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cellW = 72 / cols;
      const cellH = 68 / rows;
      const baseX = 14 + cellW * col + cellW / 2 + (Math.random() - 0.5) * 14;
      const baseY = 16 + cellH * row + cellH / 2 + (Math.random() - 0.5) * 12;
      const rot = (Math.random() - 0.5) * 18;
      const frames: FrameStyle[] = ['clean', 'polaroid', 'torn', 'arch'];
      const nextFrame = it.kind === 'photo' ? frames[Math.floor(Math.random() * frames.length)] : it.frame;
      return {
        ...it,
        x: Math.max(20, Math.min(80, baseX)),
        y: Math.max(18, Math.min(82, baseY)),
        rotation: Number(rot.toFixed(1)),
        scale: it.kind === 'photo' ? Number((0.72 + Math.random() * 0.32).toFixed(2)) : Number((0.9 + Math.random() * 0.2).toFixed(2)),
        frame: nextFrame,
        tape: it.kind === 'photo' ? Math.random() > 0.45 : it.tape,
        zIndex: idx + 1,
      };
    });
    setItems(shuffled);
  };

  // Add or update a text note sticker on the canvas
  const openAddNote = (prefill = '', promptKey?: string) => {
    setEditingNoteId(promptKey ? items.find((i) => i.promptKey === promptKey)?.id || null : null);
    setNoteDraft(prefill);
    setNoteStyleDraft('serif');
    setNoteBgDraft('paper');
    setShowNoteEditor(true);
  };

  const commitNote = () => {
    const trimmed = noteDraft.trim();
    if (!trimmed) {
      setShowNoteEditor(false);
      return;
    }
    pushUndo(items);
    if (editingNoteId) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === editingNoteId
            ? { ...it, text: trimmed, noteStyle: noteStyleDraft, noteBg: noteBgDraft }
            : it
        )
      );
      setSelectedId(editingNoteId);
    } else {
      const id = `note_${Date.now()}`;
      setItems((prev) => [
        ...prev,
        {
          id,
          kind: 'note',
          text: trimmed,
          noteStyle: noteStyleDraft,
          noteBg: noteBgDraft,
          x: 50 + (Math.random() - 0.5) * 14,
          y: 68 + (Math.random() - 0.5) * 12,
          scale: 1,
          rotation: Number(((Math.random() - 0.5) * 8).toFixed(1)),
          zIndex: nextZ(prev),
          tape: noteBgDraft === 'paper' || noteBgDraft === 'kraft',
        },
      ]);
      setSelectedId(id);
    }
    setShowNoteEditor(false);
    setEditingNoteId(null);
    setNoteDraft('');
  };

  const dropPromptToCanvas = (prompt: { key: string; question: string }) => {
    const val = answers[prompt.key]?.trim();
    if (!val) return;
    const existing = items.find((i) => i.promptKey === prompt.key);
    pushUndo(items);
    if (existing) {
      setItems((prev) => prev.map((it) => (it.id === existing.id ? { ...it, text: val } : it)));
      setSelectedId(existing.id);
    } else {
      const id = `prompt_${prompt.key}_${Date.now()}`;
      setItems((prev) => [
        ...prev,
        {
          id,
          kind: 'note',
          promptKey: prompt.key,
          text: val,
          noteStyle: prompt.key === 'word' ? 'mono' : 'italic',
          noteBg: prompt.key === 'word' ? 'ink' : 'paper',
          x: 50 + (Math.random() - 0.5) * 16,
          y: 72 + (Math.random() - 0.5) * 12,
          scale: 1,
          rotation: Number(((Math.random() - 0.5) * 7).toFixed(1)),
          zIndex: nextZ(prev),
          tape: prompt.key !== 'word',
        },
      ]);
      setSelectedId(id);
    }
    setDrawerTab('none');
  };

  // Layer actions
  const updateSelected = (patch: Partial<CanvasItem>, recordUndo = true) => {
    if (!selectedId) return;
    if (recordUndo) pushUndo(items);
    setItems((prev) => prev.map((it) => (it.id === selectedId ? { ...it, ...patch } : it)));
  };

  const bringForward = () => {
    if (!selectedItem) return;
    pushUndo(items);
    const maxZ = Math.max(...items.map((i) => i.zIndex));
    setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? { ...it, zIndex: maxZ + 1 } : it)));
  };

  const sendBackward = () => {
    if (!selectedItem) return;
    pushUndo(items);
    const minZ = Math.min(...items.map((i) => i.zIndex));
    setItems((prev) => prev.map((it) => (it.id === selectedItem.id ? { ...it, zIndex: minZ - 1 } : it)));
  };

  const duplicateSelected = () => {
    if (!selectedItem) return;
    if (selectedItem.kind === 'photo' && photoItems.length >= 6) return;
    pushUndo(items);
    const copy: CanvasItem = {
      ...selectedItem,
      id: `${selectedItem.kind}_${Date.now()}`,
      x: Math.min(86, selectedItem.x + 5),
      y: Math.min(86, selectedItem.y + 5),
      rotation: selectedItem.rotation + 4,
      zIndex: nextZ(items),
    };
    setItems((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    pushUndo(items);
    setItems((prev) => prev.filter((it) => it.id !== selectedId));
    setSelectedId(null);
  };

  const cycleFrame = () => {
    if (!selectedItem || selectedItem.kind !== 'photo') return;
    const idx = FRAMES.findIndex((f) => f.id === (selectedItem.frame || 'clean'));
    const next = FRAMES[(idx + 1) % FRAMES.length].id;
    updateSelected({ frame: next });
  };

  // Pointer gestures (Drag & Single-Handle Scale+Rotate)
  const onItemPointerDown = (e: React.PointerEvent, item: CanvasItem) => {
    e.stopPropagation();
    setSelectedId(item.id);
    if (!canvasRef.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    gestureRef.current = {
      type: 'drag',
      id: item.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origScale: item.scale,
      origRot: item.rotation,
      centerX: 0,
      centerY: 0,
      startDist: 1,
      startAngle: 0,
      snapshot: items.map((it) => ({ ...it })),
    };
  };

  const onTransformPointerDown = (e: React.PointerEvent, item: CanvasItem) => {
    e.stopPropagation();
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = rect.left + (item.x / 100) * rect.width;
    const cy = rect.top + (item.y / 100) * rect.height;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    gestureRef.current = {
      type: 'transform',
      id: item.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origScale: item.scale,
      origRot: item.rotation,
      centerX: cx,
      centerY: cy,
      startDist: Math.max(20, Math.hypot(dx, dy)),
      startAngle: Math.atan2(dy, dx),
      snapshot: items.map((it) => ({ ...it })),
    };
  };

  const onCanvasPointerMove = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    if (!g || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();

    if (g.type === 'drag') {
      const dxPct = ((e.clientX - g.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - g.startY) / rect.height) * 100;
      let nx = Math.max(6, Math.min(94, g.origX + dxPct));
      let ny = Math.max(6, Math.min(94, g.origY + dyPct));

      // Gentle magnetic center snap
      if (Math.abs(nx - 50) < 2.2) {
        nx = 50;
        setSnapX(true);
      } else {
        setSnapX(false);
      }
      if (Math.abs(ny - 50) < 2.2) {
        ny = 50;
        setSnapY(true);
      } else {
        setSnapY(false);
      }

      setItems((prev) => prev.map((it) => (it.id === g.id ? { ...it, x: nx, y: ny } : it)));
    } else if (g.type === 'transform') {
      const dx = e.clientX - g.centerX;
      const dy = e.clientY - g.centerY;
      const dist = Math.max(20, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const nextScale = Math.max(0.35, Math.min(2.1, g.origScale * (dist / g.startDist)));
      const deltaDeg = ((angle - g.startAngle) * 180) / Math.PI;
      const nextRot = g.origRot + deltaDeg;
      setItems((prev) =>
        prev.map((it) =>
          it.id === g.id
            ? { ...it, scale: Number(nextScale.toFixed(3)), rotation: Number(nextRot.toFixed(1)) }
            : it
        )
      );
    }
  };

  const onCanvasPointerUp = () => {
    const g = gestureRef.current;
    if (g) {
      const cur = items.find((i) => i.id === g.id);
      const changed =
        cur &&
        (Math.abs(cur.x - g.origX) > 0.2 ||
          Math.abs(cur.y - g.origY) > 0.2 ||
          Math.abs(cur.scale - g.origScale) > 0.01 ||
          Math.abs(cur.rotation - g.origRot) > 0.2);
      if (changed) {
        pushUndo(g.snapshot);
      }
    }
    gestureRef.current = null;
    setSnapX(false);
    setSnapY(false);
  };

  // Flatten the mood canvas to a crisp 1080x1350 WebP image for permanent storage
  const renderCanvasToBlob = async (): Promise<Blob | null> => {
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // 1. Background paper
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, EXPORT_W, EXPORT_H);

    // 2. Subtle texture
    const isDark = paper.id === 'ink' || paper.id === 'slate';
    ctx.strokeStyle = isDark ? 'rgba(250,248,244,0.12)' : 'rgba(26,25,24,0.08)';
    ctx.fillStyle = isDark ? 'rgba(250,248,244,0.14)' : 'rgba(26,25,24,0.1)';
    ctx.lineWidth = 1.5;

    if (texture === 'dots') {
      for (let x = 28; x < EXPORT_W; x += 50) {
        for (let y = 28; y < EXPORT_H; y += 50) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (texture === 'grid') {
      for (let x = 0; x < EXPORT_W; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, EXPORT_H);
        ctx.stroke();
      }
      for (let y = 0; y < EXPORT_H; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(EXPORT_W, y);
        ctx.stroke();
      }
    } else if (texture === 'ruled') {
      for (let y = 64; y < EXPORT_H; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(EXPORT_W, y);
        ctx.stroke();
      }
    }

    // 3. Sorted layers
    const sorted = [...items].sort((a, b) => a.zIndex - b.zIndex);
    for (const item of sorted) {
      const cx = (item.x / 100) * EXPORT_W;
      const cy = (item.y / 100) * EXPORT_H;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((item.rotation * Math.PI) / 180);

      if (item.kind === 'photo' && item.src) {
        try {
          const img = await loadHtmlImage(item.src);
          const aspect = item.aspect || 0.8;
          const previewW = canvasRef.current?.getBoundingClientRect().width || 400;
          const ratio = EXPORT_W / Math.max(240, previewW);
          const baseW = 170 * ratio * item.scale;
          const baseH = baseW / aspect;
          const frame = item.frame || 'clean';

          // Soft archival drop shadow
          ctx.shadowColor = 'rgba(26,25,24,0.22)';
          ctx.shadowBlur = 12 * ratio;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 5 * ratio;

          if (frame === 'polaroid') {
            const pad = 8 * ratio * item.scale;
            const bottomPad = 24 * ratio * item.scale;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(-baseW / 2 - pad, -baseH / 2 - pad, baseW + pad * 2, baseH + pad + bottomPad);
            ctx.shadowColor = 'transparent';
            ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
            ctx.strokeStyle = 'rgba(26,25,24,0.08)';
            ctx.lineWidth = Math.max(1, 0.75 * ratio);
            ctx.strokeRect(-baseW / 2 - pad, -baseH / 2 - pad, baseW + pad * 2, baseH + pad + bottomPad);
          } else if (frame === 'torn') {
            const pad = 6 * ratio * item.scale;
            ctx.save();
            drawDecklePath(ctx, -baseW / 2 - pad, -baseH / 2 - pad, baseW + pad * 2, baseH + pad * 2);
            ctx.fillStyle = '#FAF8F4';
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.clip();
            ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
            ctx.restore();
          } else if (frame === 'arch') {
            ctx.save();
            drawArchPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH);
            ctx.fillStyle = '#ECE8E0';
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.clip();
            ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
            ctx.restore();
          } else {
            ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
            ctx.shadowColor = 'transparent';
            ctx.strokeStyle = 'rgba(26,25,24,0.12)';
            ctx.lineWidth = Math.max(1, 0.75 * ratio);
            ctx.strokeRect(-baseW / 2, -baseH / 2, baseW, baseH);
          }

          // Optional translucent masking tape strip
          if (item.tape) {
            ctx.shadowColor = 'rgba(26,25,24,0.1)';
            ctx.shadowBlur = 3 * ratio;
            ctx.fillStyle = 'rgba(232,223,200,0.82)';
            const tapeW = 40 * ratio * item.scale;
            const tapeH = 16 * ratio * item.scale;
            const tapeY = frame === 'polaroid' ? -baseH / 2 - 16 * ratio * item.scale : -baseH / 2 - 8 * ratio * item.scale;
            ctx.fillRect(-tapeW / 2, tapeY, tapeW, tapeH);
          }
        } catch {
          // skip failed image cleanly
        }
      } else if (item.kind === 'note' && item.text) {
        const previewW = canvasRef.current?.getBoundingClientRect().width || 400;
        const ratio = EXPORT_W / Math.max(240, previewW);
        const fontSize = Math.round((item.noteStyle === 'mono' ? 11 : 14) * ratio * item.scale);
        const maxW = Math.round(156 * ratio * item.scale);
        const fontFamily =
          item.noteStyle === 'mono'
            ? `${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
            : item.noteStyle === 'italic'
            ? `italic ${fontSize}px Georgia, "Times New Roman", serif`
            : `${fontSize}px Georgia, "Times New Roman", serif`;
        ctx.font = fontFamily;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const displayText = item.noteStyle === 'mono' ? item.text.toUpperCase() : item.text;
        const lines = wrapCanvasText(ctx, displayText, maxW);
        const lineH = fontSize * 1.35;
        const padX = 12 * ratio * item.scale;
        const padY = 8 * ratio * item.scale;
        const boxW = Math.min(maxW + padX * 2, Math.max(60 * ratio * item.scale, Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2));
        const boxH = lines.length * lineH + padY * 2;

        const bg = item.noteBg || 'paper';
        if (bg !== 'none') {
          ctx.shadowColor = 'rgba(26,25,24,0.18)';
          ctx.shadowBlur = 8 * ratio;
          ctx.shadowOffsetY = 3 * ratio;
          ctx.fillStyle = bg === 'ink' ? '#1A1918' : bg === 'kraft' ? '#DECFAF' : '#FFFFFF';
          ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = bg === 'ink' ? '#33312E' : '#CFC9BC';
          ctx.lineWidth = Math.max(1, 0.8 * ratio);
          ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
        }

        if (item.tape && bg !== 'none') {
          ctx.fillStyle = 'rgba(232,223,200,0.82)';
          const tw = 40 * ratio * item.scale;
          const th = 16 * ratio * item.scale;
          ctx.fillRect(-tw / 2, -boxH / 2 - th * 0.65, tw, th);
        }

        ctx.fillStyle = bg === 'ink' ? '#FAF8F4' : bg === 'none' ? paper.ink : '#1A1918';
        lines.forEach((ln, idx) => {
          const ly = -((lines.length - 1) * lineH) / 2 + idx * lineH;
          ctx.fillText(ln, 0, ly);
        });
      }

      ctx.restore();
    }

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/webp', 0.86);
    });
  };

  const handleSubmit = async () => {
    if (photoItems.length === 0) {
      setError('Add at least 1 photo to your mood canvas.');
      return;
    }
    setSaving(true);
    setError('');
    setSelectedId(null);

    try {
      // Composite the Shuffles mood canvas into ONE single crisp WebP page image
      const blob = await renderCanvasToBlob();
      if (!blob) {
        throw new Error('Could not render mood canvas');
      }
      const compressed = await compressImage(blob, {
        maxEdge: 1350,
        quality: 0.8,
        filename: `mood-canvas-${Date.now()}.webp`,
      });
      const composedUrl = await uploadBlobToMediaEngine(compressed, compressed.name);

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
        photoUrl: composedUrl,
        collagePhotos: [composedUrl],
        caption:
          caption.trim() ||
          (pageType === 'daily' ? formattedAnswers[0]?.answer || 'A composed page from today' : 'A special moment'),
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

  const sortedItems = [...items].sort((a, b) => a.zIndex - b.zIndex);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-[#E6E0D3]/95 backdrop-blur-sm z-[160] flex flex-col overflow-hidden select-none"
    >
      {/* Top Drafting Desk Bar */}
      <header className="shrink-0 bg-[#FAF8F4] border-b border-[#CFC9BC] px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center border border-[#CFC9BC] text-[#1A1918] hover:bg-[#EFEBE2] transition-colors"
            title="Close studio"
          >
            <X size={16} />
          </button>

          {/* Two-part mode switcher */}
          <div className="flex border border-[#CFC9BC] bg-[#F1EDE4] p-0.5">
            {(['daily', 'moment'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPageType(m)}
                className={`relative px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] flex items-center gap-1 transition-colors ${
                  pageType === m ? 'text-[#FAF8F4]' : 'text-[#6E6A63] hover:text-[#1A1918]'
                }`}
              >
                {pageType === m && (
                  <motion.span
                    layoutId="canvas-mode-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 bg-[#1A1918]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  {m === 'daily' ? <BookOpen size={11} /> : <Sparkles size={11} />}
                  {m === 'daily' ? 'Daily' : 'Moment'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Center Undo/Redo + Shuffle */}
        <div className="flex items-center gap-1">
          <button
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo"
            className="w-8 h-8 flex items-center justify-center border border-[#CFC9BC] text-[#1A1918] disabled:opacity-30 hover:bg-[#EFEBE2]"
          >
            <Undo2 size={14} />
          </button>
          <button
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo"
            className="w-8 h-8 flex items-center justify-center border border-[#CFC9BC] text-[#1A1918] disabled:opacity-30 hover:bg-[#EFEBE2]"
          >
            <Redo2 size={14} />
          </button>
          <motion.button
            whileTap={{ rotate: 180, scale: 0.92 }}
            onClick={handleShuffleLayout}
            disabled={items.length === 0}
            title="Shuffle mood-board layout"
            className="h-8 px-2.5 flex items-center gap-1 border border-[#CFC9BC] text-[#1A1918] text-[10px] uppercase tracking-[0.12em] disabled:opacity-30 hover:bg-[#EFEBE2]"
          >
            <Shuffle size={13} />
            <span className="hidden sm:inline">Shuffle</span>
          </motion.button>
        </div>

        {/* Publish Button */}
        <button
          onClick={handleSubmit}
          disabled={saving || uploadingPhoto || photoItems.length === 0}
          className="h-8 px-3.5 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.14em] font-semibold flex items-center gap-1.5 disabled:opacity-35 hover:bg-[#33312E] transition-colors shrink-0"
        >
          {saving ? <Loader className="animate-spin" size={13} /> : <Check size={13} />}
          {saving ? 'Binding...' : 'Save Page'}
        </button>
      </header>

      {/* Main Freeform Mood Canvas Stage */}
      <main
        className="flex-1 min-h-0 flex flex-col items-center justify-center p-3 sm:p-5 overflow-hidden relative"
        onClick={() => setSelectedId(null)}
      >
        {error && (
          <div className="mb-2 px-3 py-1 bg-[#7A2323] text-[#FAF8F4] text-[11px] uppercase tracking-[0.1em]">
            {error}
          </div>
        )}

        {/* 4:5 Archival Sheet Canvas */}
        <motion.div
          ref={canvasRef}
          initial={{ y: 24, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          style={getPaperPatternStyle(paper, texture)}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={onCanvasPointerUp}
          className="relative w-full max-w-[400px] aspect-[4/5] max-h-full border border-[#CFC9BC] shadow-[0_18px_48px_rgba(26,25,24,0.2)] overflow-hidden touch-none"
        >
          {/* Smart Center Alignment Guides */}
          {snapX && (
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed border-[#1A1918]/50 pointer-events-none z-[999]" />
          )}
          {snapY && (
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px border-t border-dashed border-[#1A1918]/50 pointer-events-none z-[999]" />
          )}

          {/* Empty Canvas Prompt */}
          {items.length === 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className={`absolute inset-6 border border-dashed flex flex-col items-center justify-center text-center px-6 transition-colors ${
                paper.id === 'ink' || paper.id === 'slate'
                  ? 'border-white/30 text-[#FAF8F4]/70 hover:border-white/60'
                  : 'border-[#B8B0A0] text-[#6E6A63] hover:border-[#1A1918]'
              }`}
            >
              {uploadingPhoto ? (
                <Loader className="animate-spin mb-3" size={26} />
              ) : (
                <ImagePlus size={28} strokeWidth={1.4} className="mb-3" />
              )}
              <p className="font-serif text-lg">Start your mood canvas</p>
              <p className="text-[10px] uppercase tracking-[0.14em] mt-1 opacity-75">
                Tap to add prints, then drag, tilt, resize & layer
              </p>
            </button>
          )}

          {/* Freeform Canvas Layers */}
          {sortedItems.map((item) => {
            const isSelected = item.id === selectedId;
            const frame = item.frame || 'clean';
            return (
              <div
                key={item.id}
                style={{
                  position: 'absolute',
                  left: `${item.x}%`,
                  top: `${item.y}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: item.zIndex,
                  cursor: 'grab',
                }}
                onPointerDown={(e) => onItemPointerDown(e, item)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (item.kind === 'note') {
                    setEditingNoteId(item.id);
                    setNoteDraft(item.text || '');
                    setNoteStyleDraft(item.noteStyle || 'serif');
                    setNoteBgDraft(item.noteBg || 'paper');
                    setShowNoteEditor(true);
                  }
                }}
              >
                <motion.div
                  animate={{
                    rotate: item.rotation,
                    scale: item.scale,
                  }}
                  transition={{
                    type: 'spring',
                    stiffness: gestureRef.current ? 900 : 300,
                    damping: gestureRef.current ? 60 : 24,
                    mass: 0.4,
                  }}
                  style={{ transformOrigin: 'center center' }}
                  className="relative"
                >
                {item.kind === 'photo' && item.src && (
                  <div
                    className={`relative ${
                      frame === 'polaroid'
                        ? 'bg-white p-2 pb-6 shadow-[0_10px_24px_rgba(26,25,24,0.22)] border border-[#E5DFD3]'
                        : frame === 'torn'
                        ? 'bg-[#FAF8F4] p-1.5 shadow-[0_8px_22px_rgba(26,25,24,0.22)]'
                        : frame === 'arch'
                        ? 'overflow-hidden rounded-t-full shadow-[0_10px_24px_rgba(26,25,24,0.22)] bg-[#ECE8E0]'
                        : 'shadow-[0_10px_24px_rgba(26,25,24,0.22)] border border-[#1A1918]/10'
                    }`}
                    style={{
                      width: 170,
                      clipPath: frame === 'torn' ? makeDeckleClipPath() : undefined,
                    }}
                  >
                    <img
                      src={item.src}
                      alt="Canvas print"
                      draggable={false}
                      className="w-full block object-cover pointer-events-none"
                      style={{ aspectRatio: String(item.aspect || 0.8) }}
                    />
                  </div>
                )}

                {item.kind === 'note' && (
                  <div
                    className={`max-w-[180px] px-3 py-2 text-center leading-snug break-words ${
                      item.noteBg === 'ink'
                        ? 'bg-[#1A1918] text-[#FAF8F4] border border-[#33312E] shadow-md'
                        : item.noteBg === 'kraft'
                        ? 'bg-[#DECFAF] text-[#1A1918] border border-[#C9B794] shadow-md'
                        : item.noteBg === 'none'
                        ? ''
                        : 'bg-white text-[#1A1918] border border-[#CFC9BC] shadow-md'
                    } ${
                      item.noteStyle === 'mono'
                        ? 'font-mono text-[11px] uppercase tracking-[0.06em]'
                        : item.noteStyle === 'italic'
                        ? 'font-serif italic text-[14px]'
                        : 'font-serif text-[14px]'
                    }`}
                    style={{ color: item.noteBg === 'none' ? paper.ink : undefined }}
                  >
                    {item.text}
                  </div>
                )}

                {/* Translucent Masking Tape Strip */}
                {item.tape && item.noteBg !== 'none' && (
                  <div
                    className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-10 h-4 bg-[#E8DFC8]/85 border border-[#D4C9AE]/60 shadow-sm pointer-events-none"
                    style={{ transform: 'translateX(-50%) rotate(-2deg)' }}
                  />
                )}

                {/* Selection Frame + Single-Handle Scale & Rotate */}
                {isSelected && (
                  <>
                    <div className="absolute -inset-1 border border-dashed border-[#1A1918] pointer-events-none bg-white/5" />
                    <div
                      onPointerDown={(e) => onTransformPointerDown(e, item)}
                      title="Drag to resize & rotate"
                      className="absolute -bottom-3 -right-3 w-6 h-6 bg-[#1A1918] text-[#FAF8F4] border border-[#FAF8F4] rounded-full flex items-center justify-center shadow cursor-nwse-resize"
                    >
                      <RotateCw size={11} />
                    </div>
                  </>
                )}
                </motion.div>
              </div>
            );
          })}
        </motion.div>

        {/* Contextual Selected Layer Toolbar (floats neatly below canvas) */}
        <AnimatePresence>
          {selectedItem && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="mt-2.5 px-2 py-1.5 bg-[#1A1918] text-[#FAF8F4] flex items-center gap-1 shadow-xl max-w-full overflow-x-auto"
            >
              <button onClick={bringForward} title="Bring forward" className="px-2 py-1 hover:bg-white/15 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em]">
                <ArrowUp size={12} /> Fwd
              </button>
              <button onClick={sendBackward} title="Send backward" className="px-2 py-1 hover:bg-white/15 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em]">
                <ArrowDown size={12} /> Back
              </button>
              {selectedItem.kind === 'photo' && (
                <button onClick={cycleFrame} title="Change frame style" className="px-2 py-1 hover:bg-white/15 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em]">
                  <Layers size={12} /> {FRAMES.find((f) => f.id === (selectedItem.frame || 'clean'))?.label}
                </button>
              )}
              <button
                onClick={() => updateSelected({ tape: !selectedItem.tape })}
                title="Toggle masking tape"
                className={`px-2 py-1 hover:bg-white/15 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em] ${
                  selectedItem.tape ? 'bg-white/20' : ''
                }`}
              >
                <Paperclip size={12} /> Tape
              </button>
              {selectedItem.kind === 'note' && (
                <button
                  onClick={() => {
                    setEditingNoteId(selectedItem.id);
                    setNoteDraft(selectedItem.text || '');
                    setNoteStyleDraft(selectedItem.noteStyle || 'serif');
                    setNoteBgDraft(selectedItem.noteBg || 'paper');
                    setShowNoteEditor(true);
                  }}
                  className="px-2 py-1 hover:bg-white/15 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em]"
                >
                  <Type size={12} /> Edit
                </button>
              )}
              <button onClick={duplicateSelected} title="Duplicate" className="px-2 py-1 hover:bg-white/15 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em]">
                <Copy size={12} />
              </button>
              <button onClick={deleteSelected} title="Delete layer" className="px-2 py-1 hover:bg-red-700 flex items-center gap-1 text-[10px] uppercase tracking-[0.1em]">
                <Trash2 size={12} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Expandable Bottom Tool Drawer (Paper / Daily Prompts / Details) */}
      <AnimatePresence>
        {drawerTab !== 'none' && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="shrink-0 bg-[#FAF8F4] border-t border-[#CFC9BC] px-4 py-3 max-h-[38vh] overflow-y-auto"
          >
            <div className="max-w-lg mx-auto">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#787268] font-semibold">
                  {drawerTab === 'paper'
                    ? 'Background Paper & Texture'
                    : drawerTab === 'prompts'
                    ? 'End-of-Day Reflection Prompts'
                    : 'Page Binding & Details'}
                </span>
                <button onClick={() => setDrawerTab('none')} className="p-1 text-[#6E6A63] hover:text-[#1A1918]">
                  <X size={15} />
                </button>
              </div>

              {drawerTab === 'paper' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {PAPER_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setPaperId(p.id)}
                        className={`flex-shrink-0 flex flex-col items-center gap-1 p-1.5 border transition-colors ${
                          paperId === p.id ? 'border-[#1A1918] bg-[#EFEBE2]' : 'border-[#DDD7CB]'
                        }`}
                      >
                        <span className="w-8 h-8 border border-[#CFC9BC]" style={{ backgroundColor: p.swatch }} />
                        <span className="text-[9px] uppercase tracking-[0.1em] text-[#1A1918]">{p.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {TEXTURES.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setTexture(t.id)}
                        className={`py-1.5 border text-[10px] uppercase tracking-[0.12em] transition-colors ${
                          texture === t.id
                            ? 'bg-[#1A1918] border-[#1A1918] text-[#FAF8F4]'
                            : 'bg-white border-[#CFC9BC] text-[#1A1918] hover:bg-[#EFEBE2]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {drawerTab === 'prompts' && (
                <div className="space-y-2.5">
                  {DAILY_PROMPTS.map((p) => (
                    <div key={p.key} className="space-y-1">
                      <label className="block text-[11px] font-serif text-[#1A1918]">{p.question}</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={answers[p.key]}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [p.key]: e.target.value }))}
                          placeholder="Write a reflection..."
                          className="flex-1 px-3 py-1.5 bg-white border border-[#CFC9BC] text-xs font-serif focus:outline-none focus:border-[#1A1918]"
                        />
                        <button
                          type="button"
                          onClick={() => dropPromptToCanvas(p)}
                          disabled={!answers[p.key]?.trim()}
                          className="px-2.5 py-1.5 bg-[#1A1918] text-[#FAF8F4] text-[9px] uppercase tracking-[0.12em] disabled:opacity-30 shrink-0"
                        >
                          Pin to Canvas
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {drawerTab === 'details' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[9px] uppercase tracking-[0.14em] text-[#787268] mb-1">
                      {pageType === 'daily' ? 'Closing Note' : 'Story / Caption'}
                    </label>
                    <input
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Write a short caption for this page..."
                      className="w-full px-3 py-2 bg-white border border-[#CFC9BC] text-sm font-serif focus:outline-none focus:border-[#1A1918]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[9px] uppercase tracking-[0.14em] text-[#787268] mb-1">
                        Save to Volume
                      </label>
                      <select
                        value={selectedBookId}
                        onChange={(e) => setSelectedBookId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-white border border-[#CFC9BC] text-xs font-serif focus:outline-none focus:border-[#1A1918]"
                      >
                        {books.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[9px] uppercase tracking-[0.14em] text-[#787268] mb-1">Mood</label>
                      <select
                        value={mood}
                        onChange={(e) => setMood(e.target.value)}
                        className="w-full px-2.5 py-2 bg-white border border-[#CFC9BC] text-xs font-serif focus:outline-none focus:border-[#1A1918]"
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
                  <button
                    type="button"
                    onClick={() => setIsPublic((v) => !v)}
                    className="w-full py-2 px-3 border border-[#CFC9BC] bg-white flex items-center justify-between text-xs font-serif text-[#1A1918]"
                  >
                    <span className="flex items-center gap-2">
                      {isPublic ? <Globe size={14} /> : <Lock size={14} />}
                      {isPublic ? 'Public Page — visible on Feed & Library' : 'Private Page — only in your Library'}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.14em] px-2 py-0.5 bg-[#1A1918] text-[#FAF8F4]">
                      {isPublic ? 'Public' : 'Private'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Studio Tool Dock */}
      <footer className="shrink-0 bg-[#FAF8F4] border-t border-[#CFC9BC] px-3 py-2">
        <div className="max-w-lg mx-auto grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingPhoto || photoItems.length >= 6}
            className="flex flex-col items-center justify-center py-1.5 text-[#1A1918] hover:bg-[#EFEBE2] disabled:opacity-35 transition-colors"
          >
            {uploadingPhoto ? <Loader className="animate-spin" size={17} /> : <ImagePlus size={17} />}
            <span className="text-[9px] uppercase tracking-[0.1em] mt-0.5">
              Photo ({photoItems.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => openAddNote('')}
            className="flex flex-col items-center justify-center py-1.5 text-[#1A1918] hover:bg-[#EFEBE2] transition-colors"
          >
            <Type size={17} />
            <span className="text-[9px] uppercase tracking-[0.1em] mt-0.5">Note</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab((t) => (t === 'paper' ? 'none' : 'paper'))}
            className={`flex flex-col items-center justify-center py-1.5 transition-colors ${
              drawerTab === 'paper' ? 'bg-[#1A1918] text-[#FAF8F4]' : 'text-[#1A1918] hover:bg-[#EFEBE2]'
            }`}
          >
            <Layers size={17} />
            <span className="text-[9px] uppercase tracking-[0.1em] mt-0.5">Paper</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab((t) => (t === 'prompts' ? 'none' : 'prompts'))}
            className={`flex flex-col items-center justify-center py-1.5 transition-colors ${
              drawerTab === 'prompts' ? 'bg-[#1A1918] text-[#FAF8F4]' : 'text-[#1A1918] hover:bg-[#EFEBE2]'
            }`}
          >
            <BookOpen size={17} />
            <span className="text-[9px] uppercase tracking-[0.1em] mt-0.5">Prompts</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab((t) => (t === 'details' ? 'none' : 'details'))}
            className={`flex flex-col items-center justify-center py-1.5 transition-colors ${
              drawerTab === 'details' ? 'bg-[#1A1918] text-[#FAF8F4]' : 'text-[#1A1918] hover:bg-[#EFEBE2]'
            }`}
          >
            <SlidersHorizontal size={17} />
            <span className="text-[9px] uppercase tracking-[0.1em] mt-0.5">Details</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
        />
      </footer>

      {/* Inline Note Sticker Editor Overlay */}
      <AnimatePresence>
        {showNoteEditor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/55 flex items-center justify-center p-4"
            onClick={() => setShowNoteEditor(false)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#FAF8F4] border border-[#CFC9BC] p-5 space-y-4 shadow-2xl"
            >
              <h3 className="font-serif text-lg text-[#1A1918]">
                {editingNoteId ? 'Edit Note Sticker' : 'Add Note Sticker'}
              </h3>
              <textarea
                rows={3}
                autoFocus
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write a line, date, place, or thought..."
                className="w-full px-3 py-2 bg-white border border-[#CFC9BC] font-serif text-sm focus:outline-none focus:border-[#1A1918]"
              />
              <div className="space-y-2">
                <p className="text-[9px] uppercase tracking-[0.14em] text-[#787268]">Typeface</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['serif', 'italic', 'mono'] as NoteStyle[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setNoteStyleDraft(s)}
                      className={`py-1.5 border text-[10px] uppercase tracking-[0.1em] ${
                        noteStyleDraft === s ? 'bg-[#1A1918] text-[#FAF8F4] border-[#1A1918]' : 'bg-white border-[#CFC9BC] text-[#1A1918]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-[9px] uppercase tracking-[0.14em] text-[#787268]">Card Backing</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['paper', 'kraft', 'ink', 'none'] as NoteBg[]).map((b) => (
                    <button
                      key={b}
                      onClick={() => setNoteBgDraft(b)}
                      className={`py-1.5 border text-[10px] uppercase tracking-[0.1em] ${
                        noteBgDraft === b ? 'bg-[#1A1918] text-[#FAF8F4] border-[#1A1918]' : 'bg-white border-[#CFC9BC] text-[#1A1918]'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setShowNoteEditor(false)}
                  className="flex-1 py-2 border border-[#CFC9BC] text-[#1A1918] text-[10px] uppercase tracking-[0.12em]"
                >
                  Cancel
                </button>
                <button
                  onClick={commitNote}
                  className="flex-1 py-2 bg-[#1A1918] text-[#FAF8F4] text-[10px] uppercase tracking-[0.12em]"
                >
                  Place Note
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
