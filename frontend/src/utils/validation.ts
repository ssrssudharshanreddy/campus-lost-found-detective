export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const ALLOWED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

/** Validate an uploaded image file against allowed extensions and Vercel's 4 MB cap. */
export function validateImageFile(file: File): string {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    return 'Unsupported image format. Please choose a PNG, JPG, JPEG, or WEBP file.';
  }
  if (file.size === 0) {
    return 'Selected image file is empty.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Photo exceeds the 4 MB upload limit.';
  }
  return '';
}

/** Validate item report description length. */
export function validateReportDescription(description: string): string {
  if (description.trim().length < 3) {
    return 'Please enter at least 3 characters describing the item.';
  }
  return '';
}

/** Validate claimant identity fields for step 1 of ownership verification. */
export function validateClaimantIdentity(
  name: string,
  email: string
): { nameError: string; emailError: string } {
  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const nameError = trimmedName ? '' : 'Enter your full name to start verification.';
  const emailError =
    trimmedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
      ? ''
      : 'Enter a valid campus email address.';
  return { nameError, emailError };
}

/** Validate a 6-digit numeric recovery PIN. */
export function validateRecoveryPin(pin: string): string {
  if (!/^\d{6}$/.test(pin.trim())) {
    return 'Enter the exact 6-digit numeric Recovery PIN to complete handoff.';
  }
  return '';
}
