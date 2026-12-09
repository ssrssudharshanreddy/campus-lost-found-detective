import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as client from '../api/client';
import type { ItemCreateResponse, ItemResponse } from '../types';

const INITIAL_ITEM: ItemResponse = {
  id: 'seed-1',
  item_type: 'found',
  title: 'Navy AirPods Pro Case',
  description: 'Found navy AirPods Pro silicone case in Student Union.',
  category: 'electronics',
  brand: 'Apple',
  primary_color: 'navy',
  secondary_color: '',
  distinguishing_features: [],
  campus_zone: 'student_union',
  location_detail: 'Espresso bar',
  event_time: '2026-12-09T09:00:00Z',
  reporter_name: 'Union Staff',
  reporter_contact_masked: 'un***@campus.edu',
  image_filename: null,
  image_metadata: {},
  pii_redacted: false,
  redaction_notes: [],
  status: 'open',
  created_at: '2026-12-09T09:05:00Z',
};

describe('App Workspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(client, 'getHealth').mockResolvedValue({
      status: 'ok',
      app_name: 'CampusTrace AI',
      execution_mode: 'deterministic_fallback',
      gemini_configured: false,
      gemini_model: 'gemini-4-hydrogen',
      database_ok: true,
    });
    vi.spyOn(client, 'getCampusZones').mockResolvedValue({
      zones: [
        {
          id: 'student_union',
          name: 'Student Union',
          x: 50,
          y: 50,
          aliases: ['student union', 'su'],
          description: 'Food court and commons',
        },
      ],
      desks: [],
    });
    vi.spyOn(client, 'listItems').mockResolvedValue([INITIAL_ITEM]);
    vi.spyOn(client, 'listMatches').mockResolvedValue([]);
    vi.spyOn(client, 'listRecoveries').mockResolvedValue([]);
  });

  it('renders skip link, h1, tablist, seeded cases, and immediately updates Case Board on new item report', async () => {
    const user = userEvent.setup();

    const createdPayload: ItemCreateResponse = {
      item: {
        ...INITIAL_ITEM,
        id: 'created-2',
        item_type: 'lost',
        title: 'Lost Matte Black Keyboard',
        description: 'Left wireless keyboard in Student Union.',
      },
      matches: [],
      traces: [],
    };
    vi.spyOn(client, 'createItem').mockResolvedValue(createdPayload);

    render(<App />);

    expect(screen.getByRole('link', { name: /Skip to main content/i })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getByRole('heading', { level: 1, name: /CampusTrace AI/i })).toBeInTheDocument();

    expect(await screen.findByText('Navy AirPods Pro Case')).toBeInTheDocument();

    // Keyboard tablist navigation
    const casesTab = screen.getByRole('tab', { name: /Case Board/i });
    const matchesTab = screen.getByRole('tab', { name: /Detective Matches/i });
    casesTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(matchesTab).toHaveAttribute('aria-selected', 'true');

    // Submit a new Lost item and verify Case Board updates immediately and switches back to Cases
    await user.click(screen.getByRole('button', { name: /Report Lost \/ Found Item/i }));
    await user.type(screen.getByLabelText(/Item Title/i), 'Lost Matte Black Keyboard');
    await user.type(
      screen.getByLabelText(/Description/i),
      'Left wireless keyboard in Student Union.'
    );
    await user.click(screen.getByRole('button', { name: /Submit & Run AI Detective/i }));

    await waitFor(() =>
      expect(screen.getByText('Lost Matte Black Keyboard')).toBeInTheDocument()
    );
    expect(casesTab).toHaveAttribute('aria-selected', 'true');
  });
});
