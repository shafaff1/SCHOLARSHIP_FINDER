import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderLock,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingCards,
  Modal,
  ProgressBar,
  Select,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, formatBytes, formatShortDate } from '../lib/api';
import {
  ALLOWED_VAULT_MIME_TYPES,
  SENSITIVE_DOCUMENT_CATEGORIES,
  validateVaultUploadFile,
} from '../lib/vaultSecurity';
import type { MissingDocumentRef, VaultDocument } from '../types';

const INDIAN_DOC_CATEGORIES = [
  'All',
  'Aadhaar',
  'Income Certificate',
  'Community Certificate',
  'Caste Certificate',
  'Bonafide Certificate',
  'College ID',
  'Admission Proof',
  '10th Marksheet',
  '12th Marksheet',
  'Semester Marksheets',
  'Previous Academic Records',
  'Bank Passbook',
  'Bank Account Details',
  'Passport-size Photograph',
  'Signature',
  'Disability Certificate',
  'First Graduate Certificate',
  'Domicile Certificate',
];

const FILE_ACCEPT_ATTR = ['.pdf', '.jpg', '.jpeg', '.png', ...ALLOWED_VAULT_MIME_TYPES].join(',');

interface SignedPreviewState {
  url: string;
  expiresAt: number;
  mimeType: string;
  expired: boolean;
}

export function VaultPage() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [missing, setMissing] = useState<MissingDocumentRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');

  const [previewDoc, setPreviewDoc] = useState<VaultDocument | null>(null);
  const [signedPreview, setSignedPreview] = useState<SignedPreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Bonafide Certificate');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { notify } = useToast();

  const loadVault = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.getVault();
      setDocuments(res.documents);
      setMissing(res.missing);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load Document Vault';
      setLoadError(msg);
      notify(msg, 'info');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  // Isolate document state strictly by authenticated user ID; wipe cache on logout or user switch
  useEffect(() => {
    setDocuments([]);
    setMissing([]);
    setPreviewDoc(null);
    setSignedPreview(null);
    setPreviewError('');
    setSelectedFile(null);
    setUploadError('');
    setTitle('');
    setExpiryDate('');
    setNotes('');
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (user?.id) {
      loadVault();
    } else {
      setLoading(false);
    }
  }, [user?.id, loadVault]);

  // Expire temporary signed preview URL cleanly once TTL elapses or when tab regains focus
  useEffect(() => {
    if (!signedPreview || signedPreview.expired || !signedPreview.url) return;

    const markExpiredIfStale = () => {
      if (Date.now() >= signedPreview.expiresAt) {
        setSignedPreview((prev) => (prev ? { ...prev, url: '', expired: true } : null));
      }
    };

    const msRemaining = signedPreview.expiresAt - Date.now();
    if (msRemaining <= 0) {
      markExpiredIfStale();
      return;
    }

    const timer = window.setTimeout(markExpiredIfStale, msRemaining);
    const onVisibilityOrFocus = () => markExpiredIfStale();
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [signedPreview]);

  const handleFilePick = async (file: File | null) => {
    setUploadError('');
    if (!file) return;
    const check = await validateVaultUploadFile(file);
    if (!check.ok) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadError(check.error);
      notify(check.error, 'info');
      return;
    }
    setSelectedFile(file);
    if (!title) {
      setTitle(
        check.displayFileName
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
      );
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');

    const check = await validateVaultUploadFile(selectedFile);
    if (!check.ok) {
      setUploadError(check.error);
      notify(check.error, 'info');
      return;
    }

    setUploading(true);
    setUploadProgress(20);
    const timer = window.setInterval(() => {
      setUploadProgress((p) => (p < 80 ? p + 15 : p));
    }, 120);

    try {
      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('category', category);
      fd.append('expiry_date', expiryDate);
      fd.append('notes', notes);
      fd.append('file', selectedFile!);

      await api.uploadVaultDoc(fd);
      setUploadProgress(100);
      notify('File uploaded over HTTPS and stored in your private Document Vault.');
      setSelectedFile(null);
      setTitle('');
      setExpiryDate('');
      setNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadVault();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setUploadError(msg);
      notify(msg, 'info');
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
      }, 250);
    }
  };

  const fetchPreviewLink = useCallback(async (doc: VaultDocument) => {
    setPreviewLoading(true);
    setPreviewError('');
    setSignedPreview(null);
    try {
      const access = await api.getVaultDocumentAccessUrl(doc.id);
      setSignedPreview({
        url: access.url,
        expiresAt: access.expiresAt,
        mimeType: access.mimeType,
        expired: false,
      });
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : 'Unable to generate temporary secure preview.'
      );
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  const openPreview = async (doc: VaultDocument) => {
    setPreviewDoc(doc);
    await fetchPreviewLink(doc);
  };

  const closePreview = () => {
    setPreviewDoc(null);
    setSignedPreview(null);
    setPreviewError('');
    setPreviewLoading(false);
  };

  const handleDownload = async (doc: VaultDocument) => {
    setDownloadingId(doc.id);
    try {
      const access = await api.getVaultDocumentAccessUrl(doc.id, { download: true });
      const anchor = document.createElement('a');
      anchor.href = access.url;
      anchor.download = access.fileName;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download private file.', 'info');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleVerify = async (doc: VaultDocument) => {
    const nextState = doc.verification_state === 'Verified' ? 'Pending Review' : 'Verified';
    try {
      await api.updateVaultDoc(doc.id, { verification_state: nextState });
      notify(`Document marked as ${nextState}.`);
      await loadVault();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Update failed', 'info');
    }
  };

  const handleDelete = async (doc: VaultDocument) => {
    try {
      await api.deleteVaultDoc(doc.id);
      if (previewDoc?.id === doc.id) closePreview();
      notify(`Removed ${doc.title} from Vault.`);
      await loadVault();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Delete failed', 'info');
    }
  };

  const filtered =
    activeCategory === 'All'
      ? documents
      : documents.filter((d) => d.category === activeCategory);

  const verifiedCount = documents.filter((d) => d.verification_state === 'Verified').length;
  const isSensitiveCategory = SENSITIVE_DOCUMENT_CATEGORIES.has(category);

  return (
    <AppShell
      title="Indian Scholarship Document Vault"
      subtitle="Private user-isolated certificate storage with 60-second signed links for NSP, State SSP, AICTE, CSR, and college schemes"
      actions={
        <Badge tone="primary" icon={<Lock className="w-3.5 h-3.5 text-[#6A7E3F]" />}>
          {verifiedCount}/{documents.length} Verified Certificates
        </Badge>
      }
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card padding="md" className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Add Indian Scholarship Certificate
                </h2>
                <p className="text-xs font-dm text-[#4C5C2D]/68">
                  Accepted: PDF, JPG, JPEG, PNG up to 5 MB · Stored privately per authenticated account
                </p>
              </div>
              <ShieldCheck className="w-5 h-5 text-[#6A7E3F]" />
            </div>

            <form onSubmit={handleUpload} className="space-y-4">
              {uploadError && (
                <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
                  <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              <div
                role="button"
                tabIndex={0}
                aria-label="Select certificate or marksheet file"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  void handleFilePick(e.dataTransfer.files?.[0] || null);
                }}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition ${
                  dragActive
                    ? 'border-[#4C5C2D] bg-[#6A7E3F]/12'
                    : 'border-[#6A7E3F]/38 bg-[#6A7E3F]/[0.03] hover:border-[#6A7E3F] hover:bg-[#6A7E3F]/[0.06]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={FILE_ACCEPT_ATTR}
                  className="hidden"
                  onChange={(e) => {
                    void handleFilePick(e.target.files?.[0] || null);
                  }}
                />
                <div className="w-10 h-10 rounded-xl bg-[#6A7E3F]/12 border border-[#6A7E3F]/25 flex items-center justify-center text-[#6A7E3F] mx-auto mb-2.5">
                  <UploadCloud className="w-5 h-5" />
                </div>
                {selectedFile ? (
                  <p className="text-sm font-dm font-semibold text-[#4C5C2D]">
                    Selected: {selectedFile.name} ({formatBytes(selectedFile.size)})
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-dm font-semibold text-[#4C5C2D]">
                      Drop PDF, JPG, JPEG, or PNG here, or click to select
                    </p>
                    <p className="text-xs font-dm text-[#4C5C2D]/65 mt-1">
                      Max size 5 MB · Verified by file signature and private bucket ownership policies
                    </p>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Document Title"
                  placeholder="e.g. TNEA Seat Allotment Admission Proof"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <Select
                  label="Indian Document Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={INDIAN_DOC_CATEGORIES.filter((c) => c !== 'All').map((c) => ({
                    label: c,
                    value: c,
                  }))}
                />
              </div>

              {isSensitiveCategory && (
                <div className="rounded-lg bg-[#6A7E3F]/[0.07] border border-[#6A7E3F]/25 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
                  <Lock className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
                  <span>
                    {category === 'Aadhaar'
                      ? 'Upload Aadhaar only if strictly mandated by an active target scheme, and prefer a Masked Aadhaar scan (last 4 digits only).'
                      : `Avoid entering Aadhaar or full bank account numbers into document titles or notes for "${category}".`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Validity / Expiry Date (Optional)"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
                <Input
                  label="Verification / Issuing Authority Note"
                  placeholder="e.g. Issued by Tahsildar via TN e-Sevai"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {uploading && (
                <ProgressBar value={uploadProgress} label="Uploading to private Supabase vault..." />
              )}

              <div className="flex justify-end">
                <Button type="submit" variant="primary" loading={uploading} disabled={!selectedFile}>
                  Upload Privately to Vault
                </Button>
              </div>
            </form>
          </Card>

          <div className="lg:col-span-5 space-y-5">
            <Card tone="deep" padding="md" className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#FBF6F6]/12 flex items-center justify-center">
                  <Lock className="w-4 h-4 text-[#FBF6F6]" />
                </div>
                <div>
                  <h3 className="font-montserrat font-semibold text-sm text-[#FBF6F6]">
                    Sensitive Student Data Protection
                  </h3>
                  <p className="text-xs font-dm text-[#FBF6F6]/75">
                    Private bucket isolation · 60-second signed preview links
                  </p>
                </div>
              </div>
              <p className="text-xs font-dm text-[#FBF6F6]/82 leading-relaxed">
                Uploaded certificates are stored in a private Supabase Storage bucket partitioned by
                your authenticated user ID and enforced with Row Level Security. Preview links expire
                automatically after 60 seconds and are never shared publicly or sent to external AI
                APIs.
              </p>
            </Card>

            <Card tone="tinted" padding="md" className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Scheme-Specific Missing Documents
                </h3>
                <Badge tone={missing.length > 0 ? 'dashed' : 'primary'}>
                  {missing.length} Gap(s)
                </Badge>
              </div>

              {missing.length === 0 ? (
                <div className="flex items-center gap-2 text-xs font-dm text-[#4C5C2D]/80 py-2">
                  <CheckCircle2 className="w-4 h-4 text-[#6A7E3F]" />
                  All saved and tracked Indian schemes have matching document categories uploaded.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {missing.map((m, i) => (
                    <div
                      key={`${m.category}-${i}`}
                      className="rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/22 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-dm font-semibold text-[#4C5C2D]">{m.category}</p>
                        <p className="text-[11px] font-dm text-[#4C5C2D]/70 truncate">
                          Needed for {m.scholarship_name}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setCategory(m.category);
                          setTitle(`${m.category} — Official Scan`);
                        }}
                      >
                        Prepare
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {INDIAN_DOC_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-2.5 py-1 rounded-lg text-xs font-dm font-medium border transition cursor-pointer ${
                activeCategory === cat
                  ? 'bg-[#6A7E3F] text-[#FBF6F6] border-[#6A7E3F]'
                  : 'bg-[#FBF6F6] text-[#4C5C2D] border-[#6A7E3F]/22 hover:border-[#6A7E3F]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {loading ? (
          <LoadingCards count={4} />
        ) : loadError ? (
          <ErrorState
            title="Unable to load Document Vault"
            message={loadError}
            onRetry={loadVault}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FolderLock className="w-5 h-5" />}
            title="No documents stored in this category"
            description="Only upload categories requested by the Indian scholarships you plan to apply for."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((doc) => (
              <Card key={doc.id} interactive padding="md" className="flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#6A7E3F]/10 border border-[#6A7E3F]/22 flex items-center justify-center text-[#6A7E3F] shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-montserrat font-semibold text-sm text-[#4C5C2D] truncate">
                          {doc.title}
                        </h3>
                        <p className="text-xs font-dm text-[#4C5C2D]/68 truncate">
                          {doc.file_name} · {formatBytes(doc.file_size)}
                        </p>
                      </div>
                    </div>

                    <Badge
                      tone={
                        doc.verification_state === 'Verified'
                          ? 'primary'
                          : doc.verification_state === 'Pending Review'
                            ? 'dashed'
                            : 'solid'
                      }
                    >
                      {doc.verification_state}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-dm text-[#4C5C2D]/72 pt-1">
                    <Badge tone="subtle">{doc.category}</Badge>
                    <span>
                      Validity: {doc.expiry_date ? formatShortDate(doc.expiry_date) : 'No fixed expiry'}
                    </span>
                  </div>

                  {doc.notes && (
                    <p className="text-xs font-dm text-[#4C5C2D]/75 bg-[#6A7E3F]/[0.04] rounded-lg px-3 py-2 border border-[#6A7E3F]/14">
                      {doc.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#6A7E3F]/14">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        void openPreview(doc);
                      }}
                      icon={<Eye className="w-3.5 h-3.5" />}
                    >
                      Preview
                    </Button>
                    {doc.storage_path && (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={downloadingId === doc.id}
                        onClick={() => {
                          void handleDownload(doc);
                        }}
                        icon={<Download className="w-3.5 h-3.5" />}
                      >
                        Download
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void handleVerify(doc);
                      }}
                      icon={
                        doc.verification_state === 'Verified' ? (
                          <AlertCircle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#6A7E3F]" />
                        )
                      }
                    >
                      {doc.verification_state === 'Verified' ? 'Unverify' : 'Mark Verified'}
                    </Button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void handleDelete(doc);
                    }}
                    aria-label={`Delete ${doc.title}`}
                    className="p-2 rounded-lg text-[#4C5C2D]/60 hover:text-[#4C5C2D] hover:bg-[#4C5C2D]/10 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(previewDoc)}
        onClose={closePreview}
        title={previewDoc?.title || 'Document Preview'}
        subtitle={
          previewDoc
            ? `${previewDoc.category} · ${previewDoc.file_name} (${previewDoc.verification_state})`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {previewDoc && (
          <div className="space-y-4">
            {previewLoading ? (
              <div className="py-10 flex flex-col items-center gap-3 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#6A7E3F]" />
                <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]">
                  Authorizing temporary 60-second signed preview...
                </p>
              </div>
            ) : previewError ? (
              <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/30 p-4 space-y-3 text-xs sm:text-sm font-dm text-[#4C5C2D]">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
                  <span>{previewError}</span>
                </div>
                {previewDoc.storage_path && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void fetchPreviewLink(previewDoc);
                    }}
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                  >
                    Retry Temporary Link
                  </Button>
                )}
              </div>
            ) : signedPreview?.expired ? (
              <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/28 p-5 text-center space-y-3">
                <p className="text-sm font-dm font-medium text-[#4C5C2D]">
                  Temporary preview link expired after 60 seconds for your security.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    void fetchPreviewLink(previewDoc);
                  }}
                  icon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Generate Fresh 60s Preview
                </Button>
              </div>
            ) : signedPreview?.url ? (
              <div className="space-y-3">
                {signedPreview.mimeType.startsWith('image/') ? (
                  <div className="rounded-lg border border-[#6A7E3F]/22 bg-[#6A7E3F]/[0.03] p-2 flex justify-center">
                    <img
                      src={signedPreview.url}
                      alt={previewDoc.title}
                      onError={() =>
                        setSignedPreview((prev) => (prev ? { ...prev, url: '', expired: true } : null))
                      }
                      className="max-h-[60vh] w-auto object-contain rounded"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <object
                      data={signedPreview.url}
                      type="application/pdf"
                      className="w-full h-[58vh] rounded-lg border border-[#6A7E3F]/25 bg-[#FBF6F6]"
                    >
                      <div className="p-6 text-center text-xs sm:text-sm font-dm text-[#4C5C2D] space-y-3">
                        <p>Inline PDF preview is unavailable in this browser.</p>
                        <a
                          href={signedPreview.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold text-[#6A7E3F] underline"
                        >
                          Open Secure Temporary PDF
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </object>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-dm text-[#4C5C2D]/75">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#6A7E3F]" />
                    Temporary private access active (expires in 60s)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void fetchPreviewLink(previewDoc);
                      }}
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                    >
                      Refresh Link
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={downloadingId === previewDoc.id}
                      onClick={() => {
                        void handleDownload(previewDoc);
                      }}
                      icon={<Download className="w-3.5 h-3.5" />}
                    >
                      Download
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between text-xs font-dm text-[#4C5C2D]/70 pt-2 border-t border-[#6A7E3F]/14">
              <span>Uploaded: {formatShortDate(previewDoc.uploaded_at)}</span>
              <span>
                Validity:{' '}
                {previewDoc.expiry_date ? formatShortDate(previewDoc.expiry_date) : 'No fixed expiry'}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
