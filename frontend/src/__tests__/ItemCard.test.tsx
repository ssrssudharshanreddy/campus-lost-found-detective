import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ItemCard } from '../components/ItemCard';
import type { ItemResponse } from '../types';

const SAMPLE_ITEM: ItemResponse & { hidden_details?: string[] } = {
  id: 'item-123',
  item_type: 'found',
  title: 'Teal Hydro Flask Water Bottle',
  description: 'Found near Science Library study desk. Contact [REDACTED_EMAIL].',
  category: 'bottle_flask',
  brand: 'Hydro Flask',
  primary_color: 'teal',
  secondary_color: 'black',
  distinguishing_features: ['mountain decal'],
  campus_zone: 'science_library',
  location_detail: '2nd floor desk',
  event_time: '2026-12-09T10:00:00Z',
  reporter_name: 'Library Staff',
  reporter_contact_masked: 'li***@campus.edu',
  image_filename: null,
  image_metadata: {},
  pii_redacted: true,
  redaction_notes: ['email'],
  status: 'open',
  created_at: '2026-12-09T10:05:00Z',
  hidden_details: ['SECRET_ENGRAVED_INITIALS_XYZ'],
};

describe('ItemCard', () => {
  it('renders public metadata and PII redaction notice while never rendering hidden_details', async () => {
    const user = userEvent.setup();
    const onInspect = vi.fn();
    const onRunMatch = vi.fn();

    render(<ItemCard item={SAMPLE_ITEM} onInspect={onInspect} onRunMatch={onRunMatch} />);

    expect(screen.getByRole('heading', { level: 3, name: /Teal Hydro Flask/i })).toBeInTheDocument();
    expect(screen.getByText(/Automatic PII Redaction Applied/i)).toBeInTheDocument();
    expect(screen.getByText('Science Library')).toBeInTheDocument();
    expect(screen.queryByText(/SECRET_ENGRAVED_INITIALS_XYZ/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Inspect Case & Traces/i }));
    expect(onInspect).toHaveBeenCalledWith(SAMPLE_ITEM);

    await user.click(screen.getByRole('button', { name: /Run Detective Match/i }));
    expect(onRunMatch).toHaveBeenCalledWith(SAMPLE_ITEM);
  });
});
