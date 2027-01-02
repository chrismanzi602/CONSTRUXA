/**
 * CONSTRUXA AI — Document Intelligence Pipeline
 *
 * Validates document metadata/storage keys, screens extracted text for prompt
 * injection and secrets, then delegates structured extraction to the active
 * replaceable AI provider. Treats all document text as untrusted data.
 */

import { randomUUID } from 'node:crypto';
import { AppError } from '../../core/errors';
import { logger } from '../../core/logger';
import { detectPromptInjectionSignals, redactSensitivePatterns } from './ai.policy';
import { getAiProvider } from './ai.provider';
import type { AiDocumentAnalysisInput, AiDocumentExtractionResult } from './ai.types';

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB metadata ceiling
export const MAX_TEXT_CONTENT_CHARS = 100_000; // 100 KB inline text ceiling

function isSafeStorageKey(storageKey: string): boolean {
  if (!storageKey) return true;
  if (storageKey.includes('..')) return false;
  if (storageKey.startsWith('/') || storageKey.startsWith('\\')) return false;
  if (storageKey.includes('\\')) return false;
  // Reject control characters including null bytes
  for (let i = 0; i < storageKey.length; i++) {
    const code = storageKey.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

function isSafeFileName(fileName: string): boolean {
  const trimmed = fileName.trim();
  if (!trimmed || trimmed.length > 255) return false;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return false;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export async function analyzeDocumentContent(
  input: AiDocumentAnalysisInput,
  context?: { companyId: string | null; userId: string }
): Promise<AiDocumentExtractionResult> {
  if (!isSafeFileName(input.fileName)) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'Invalid document file name.',
    });
  }

  if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(input.mimeType as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number])) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: `Unsupported document MIME type "${input.mimeType}".`,
      details: { allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES },
    });
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_DOCUMENT_BYTES) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: `Document size must be between 1 byte and ${MAX_DOCUMENT_BYTES} bytes (10 MB).`,
    });
  }

  if (input.storageKey && !isSafeStorageKey(input.storageKey)) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'Invalid document storageKey: path traversal or unsafe characters detected.',
    });
  }

  const trimmedText = input.textContent.trim();
  if (!trimmedText) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'Document textContent is required for extraction.',
    });
  }
  if (trimmedText.length > MAX_TEXT_CONTENT_CHARS) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: `Document textContent exceeds maximum length of ${MAX_TEXT_CONTENT_CHARS} characters.`,
    });
  }

  const provider = getAiProvider();
  if (!provider.isConfigured) {
    throw new AppError({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'AI document analysis service is not configured on this server (missing GEMINI_API_KEY).',
      details: { aiErrorCategory: 'PROVIDER_UNAVAILABLE' },
    });
  }

  const injection = detectPromptInjectionSignals(trimmedText);
  if (injection.flagged) {
    logger.warn('Prompt injection signals detected in uploaded document text', {
      fileName: input.fileName,
      signals: injection.signals,
      userId: context?.userId,
      companyId: context?.companyId,
    });
  }

  const sanitizedText = redactSensitivePatterns(trimmedText);

  const extracted = await provider.analyzeDocument({
    fileName: input.fileName,
    documentHint: input.documentHint,
    sanitizedText,
    promptInjectionFlagged: injection.flagged,
  });

  // Never trust a model claim of 'verified' for raw user-supplied document text
  const safeClaims = extracted.claims.map((c) => ({
    label: redactSensitivePatterns(c.label),
    kind: c.kind === 'verified' ? ('user_provided' as const) : c.kind,
  }));

  const safeMissing = [...extracted.missingInformation.map(redactSensitivePatterns)];
  if (injection.flagged) {
    safeMissing.unshift('Potential prompt-injection text was detected in the document and ignored.');
  }

  return {
    responseId: `doc_${randomUUID()}`,
    documentType: extracted.documentType,
    summary: redactSensitivePatterns(extracted.summary),
    extractedDates: extracted.extractedDates.map(redactSensitivePatterns),
    extractedQuantities: extracted.extractedQuantities.map(redactSensitivePatterns),
    extractedPrices: extracted.extractedPrices.map(redactSensitivePatterns),
    keyEntities: extracted.keyEntities.map(redactSensitivePatterns),
    inconsistencies: extracted.inconsistencies.map(redactSensitivePatterns),
    missingInformation: safeMissing,
    claims: safeClaims,
    sourceReferences: extracted.sourceReferences.map((ref) => ({
      documentName: ref.documentName,
      ...(ref.section ? { section: ref.section } : {}),
      excerpt: redactSensitivePatterns(ref.excerpt),
    })),
    promptInjectionFlagged: injection.flagged,
    requiresProfessionalVerification: extracted.requiresProfessionalVerification,
    provider: provider.name,
    model: provider.model,
  };
}
