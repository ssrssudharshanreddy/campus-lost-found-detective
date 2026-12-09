import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../api/client';
import { ReportItemModal } from '../components/ReportItemModal';
import type { CampusZoneResponse, ItemCreateResponse } from '../types';

const ZONES: CampusZoneResponse[] = [
  {
    id: 'science_library',
    name: 'Science Library',
    x: 40,
    y: 35,
    aliases: ['scilib', 'science library'],
    description: 'Bioinformatics and STEM reading rooms',
  },
];

describe('ReportItemModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows role=alert validation errors for short descriptions and oversized (> 4 MB) files', async () => {
    const user = userEvent.setup();
    render(
      <ReportItemModal
        isOpen
        onClose={vi.fn()}
        zones={ZONES}
        onCreated={vi.fn()}
        onInspectMatches={vi.fn()}
      />
    );

    await user.click(screen.getByRole('button', { name: /Submit & Run AI Detective/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 3 characters/i);

    const fileInput = screen.getByLabelText(/Item Photo/i) as HTMLInputElement;
    const oversized = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'huge.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [oversized] } });

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => /4 MB upload limit/i.test(el.textContent ?? ''))).toBe(true);
  });

  it('submits valid Lost item report and displays profiling summary', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();

    const mockResponse: ItemCreateResponse = {
      item: {
        id: 'new-item-1',
        item_type: 'lost',
        title: 'Silver Bose Headphones',
        description: 'Lost silver Bose headphones. Email [REDACTED_EMAIL].',
        category: 'electronics',
        brand: 'Bose',
        primary_color: 'silver',
        secondary_color: '',
        distinguishing_features: [],
        campus_zone: 'science_library',
        location_detail: 'SciLib 2nd floor',
        event_time: '2026-12-09T12:00:00Z',
        reporter_name: 'Alex',
        reporter_contact_masked: 'al***@campus.edu',
        image_filename: null,
        image_metadata: {},
        pii_redacted: true,
        redaction_notes: ['email'],
        status: 'open',
        created_at: '2026-12-09T12:01:00Z',
      },
      matches: [],
      traces: [],
    };

    const createSpy = vi.spyOn(client, 'createItem').mockResolvedValue(mockResponse);

    render(
      <ReportItemModal
        isOpen
        onClose={vi.fn()}
        zones={ZONES}
        onCreated={onCreated}
        onInspectMatches={vi.fn()}
      />
    );

    await user.type(screen.getByLabelText(/Item Title/i), 'Silver Bose Headphones');
    await user.type(
      screen.getByLabelText(/Description/i),
      'Lost silver Bose headphones at SciLib 2nd floor. Email alex@campus.edu'
    );
    await user.click(screen.getByRole('button', { name: /Submit & Run AI Detective/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(onCreated).toHaveBeenCalledWith(mockResponse);
    expect(await screen.findByText(/Case Created: Silver Bose Headphones/i)).toBeInTheDocument();
    expect(screen.getByText(/Sensitive PII Automatically Redacted/i)).toBeInTheDocument();
  });
});
