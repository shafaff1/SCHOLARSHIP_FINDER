export const VAULT_STORAGE_BUCKET = 'student-documents';
export const MAX_VAULT_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const SIGNED_URL_TTL_SECONDS = 60;

export const ALLOWED_VAULT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export type AllowedVaultMimeType = (typeof ALLOWED_VAULT_MIME_TYPES)[number];

export const ALLOWED_VAULT_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'] as const;

export const SENSITIVE_DOCUMENT_CATEGORIES = new Set<string>([
  'Aadhaar',
  'Bank Passbook',
  'Bank Account Details',
  'Income Certificate',
  'Community Certificate',
  'Caste Certificate',
]);

const MIME_TO_EXTENSIONS: Record<AllowedVaultMimeType, readonly string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};

const DISALLOWED_PATTERNS = /\.(html?|svg|js|mjs|cjs|ts|tsx|exe|bat|cmd|sh|ps1|php|py|pl|rb|xml|xhtml|swf|jar|dll|msi)$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type VaultUploadValidationResult =
  | {
      ok: true;
      mimeType: AllowedVaultMimeType;
      extension: string;
      safeFileName: string;
      displayFileName: string;
    }
  | {
      ok: false;
      error: string;
    };

export function sanitizeDisplayFilename(rawName: string): string {
  const leaf = rawName.split(/[/\\]/).pop() || 'document';
  const cleaned = leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.slice(0, 120) || 'document';
}

export function sanitizeStorageFilename(rawName: string, extension: string): string {
  const leaf = rawName.split(/[/\\]/).pop() || 'document';
  const withoutExt = leaf.replace(/\.[^.]+$/, '');
  const safeStem = withoutExt
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  const stem = safeStem || 'certificate';
  return `${stem}.${extension.toLowerCase()}`;
}

export function detectMagicSignature(bytes: Uint8Array): AllowedVaultMimeType | 'unsafe_text' | null {
  if (bytes.length < 4) return null;

  // Reject HTML / SVG / XML / Script documents and polyglot payloads
  const asciiHead = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.slice(0, Math.min(bytes.length, 512)))
    .trimStart()
    .toLowerCase();
  if (
    asciiHead.startsWith('<svg') ||
    asciiHead.startsWith('<!doctype') ||
    asciiHead.startsWith('<html') ||
    asciiHead.startsWith('<script') ||
    asciiHead.startsWith('<?xml') ||
    /(<svg[\s>/]|<html[\s>]|<!doctype\b|<script[\s>])/i.test(asciiHead)
  ) {
    return 'unsafe_text';
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  return null;
}

export async function validateVaultUploadFile(file: File | null): Promise<VaultUploadValidationResult> {
  if (!file) {
    return {
      ok: false,
      error: 'Please choose a PDF, JPG, JPEG, or PNG certificate file to upload.',
    };
  }

  if (file.size <= 0) {
    return { ok: false, error: 'The selected file is empty and cannot be uploaded.' };
  }

  if (file.size > MAX_VAULT_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'File exceeds the 5 MB maximum upload limit. Compress the scan and try again.',
    };
  }

  const displayFileName = sanitizeDisplayFilename(file.name);
  if (displayFileName.includes('..') || DISALLOWED_PATTERNS.test(displayFileName)) {
    return {
      ok: false,
      error: 'Unsupported or unsafe file type. Only PDF, JPG, JPEG, and PNG documents are allowed.',
    };
  }

  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(displayFileName);
  const extension = extMatch ? extMatch[1].toLowerCase() : '';
  if (!(ALLOWED_VAULT_EXTENSIONS as readonly string[]).includes(extension)) {
    return {
      ok: false,
      error: 'Only PDF, JPG, JPEG, and PNG files are allowed in the Document Vault.',
    };
  }

  const normalizedMime = (file.type || '').trim().toLowerCase();
  if (!(ALLOWED_VAULT_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
    return {
      ok: false,
      error: 'Unsupported file MIME type. Upload a valid PDF, JPG, JPEG, or PNG document.',
    };
  }

  const typedMime = normalizedMime as AllowedVaultMimeType;
  if (!MIME_TO_EXTENSIONS[typedMime].includes(extension)) {
    return {
      ok: false,
      error: 'File extension does not match the file MIME type.',
    };
  }

  const headerSlice = file.slice(0, 512);
  const bytes = new Uint8Array(await headerSlice.arrayBuffer());
  const detected = detectMagicSignature(bytes);

  if (detected === 'unsafe_text' || detected === null || detected !== typedMime) {
    return {
      ok: false,
      error:
        'File signature verification failed. Upload an authentic PDF, JPG, JPEG, or PNG document.',
    };
  }

  return {
    ok: true,
    mimeType: typedMime,
    extension,
    safeFileName: sanitizeStorageFilename(displayFileName, extension),
    displayFileName,
  };
}

export function buildVaultStoragePath(
  userId: string,
  docId: string,
  safeFileName: string
): string {
  if (!UUID_RE.test(userId) || !UUID_RE.test(docId)) {
    throw new Error('Invalid user or document UUID for vault storage path.');
  }
  if (
    !safeFileName ||
    safeFileName.includes('/') ||
    safeFileName.includes('\\') ||
    safeFileName.includes('..')
  ) {
    throw new Error('Unsafe storage filename rejected.');
  }
  return `${userId}/${docId}/${safeFileName}`;
}

export function isValidOwnedStoragePath(storagePath: string, userId: string): boolean {
  if (!storagePath || !UUID_RE.test(userId)) return false;
  if (storagePath.includes('..') || storagePath.includes('\\')) return false;
  const escapedUid = userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `^${escapedUid}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]+\\.(pdf|jpg|jpeg|png)$`,
    'i'
  );
  return pattern.test(storagePath);
}
