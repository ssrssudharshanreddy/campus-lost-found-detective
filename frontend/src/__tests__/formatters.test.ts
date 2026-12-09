import { describe, expect, it } from 'vitest';
import {
  formatCampusZone,
  formatCategory,
  formatScorePercent,
  getScoreTier,
} from '../utils/formatters';
import {
  MAX_UPLOAD_BYTES,
  validateClaimantIdentity,
  validateImageFile,
  validateRecoveryPin,
  validateReportDescription,
} from '../utils/validation';

describe('formatters & validation utilities', () => {
  it('formats campus zones, categories, and score tiers', () => {
    expect(formatCampusZone('science_library')).toBe('Science Library');
    expect(formatCategory('bottle_flask')).toBe('Bottle & Flask');
    expect(formatScorePercent(92.34)).toBe('92%');
    expect(getScoreTier(88).label).toBe('High Confidence');
    expect(getScoreTier(72).label).toBe('Probable Match');
  });

  it('enforces the 4 MB upload limit and allowed extensions', () => {
    expect(MAX_UPLOAD_BYTES).toBe(4 * 1024 * 1024);

    const validFile = new File([new Uint8Array(1024)], 'photo.png', { type: 'image/png' });
    expect(validateImageFile(validFile)).toBe('');

    const badExt = new File([new Uint8Array(256)], 'doc.pdf', { type: 'application/pdf' });
    expect(validateImageFile(badExt)).toContain('Unsupported image format');

    const emptyFile = new File([], 'empty.png', { type: 'image/png' });
    expect(validateImageFile(emptyFile)).toContain('empty');

    const oversized = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'big.jpg', {
      type: 'image/jpeg',
    });
    expect(validateImageFile(oversized)).toContain('4 MB');
  });

  it('validates descriptions, claimant identity, and 6-digit recovery PINs', () => {
    expect(validateReportDescription('ab')).toContain('3 characters');
    expect(validateReportDescription('Blue water bottle')).toBe('');

    expect(validateClaimantIdentity('', 'bad')).toEqual({
      nameError: 'Enter your full name to start verification.',
      emailError: 'Enter a valid campus email address.',
    });
    expect(validateClaimantIdentity('Maya Lin', 'mlin@campus.edu')).toEqual({
      nameError: '',
      emailError: '',
    });

    expect(validateRecoveryPin('12345')).toContain('6-digit');
    expect(validateRecoveryPin('721537')).toBe('');
  });
});
