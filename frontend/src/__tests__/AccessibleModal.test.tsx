import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AccessibleDialog } from '../components/AccessibleModal';

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Launch Modal
      </button>
      <AccessibleDialog isOpen={open} onClose={() => setOpen(false)} labelledBy="dlg-title">
        <h2 id="dlg-title">Test Dialog</h2>
        <button type="button" onClick={() => setOpen(false)}>
          First Action
        </button>
        <button type="button">Second Action</button>
      </AccessibleDialog>
    </div>
  );
}

describe('AccessibleDialog', () => {
  it('renders dialog semantics, traps Tab focus, closes on Escape, and restores focus', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const trigger = screen.getByRole('button', { name: 'Launch Modal' });
    trigger.focus();
    await user.click(trigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'dlg-title');

    const firstBtn = screen.getByRole('button', { name: 'First Action' });
    const secondBtn = screen.getByRole('button', { name: 'Second Action' });

    await waitFor(() => expect(firstBtn).toHaveFocus());

    await user.tab();
    expect(secondBtn).toHaveFocus();

    // Tab wraps back to first focusable element inside the modal
    await user.tab();
    expect(firstBtn).toHaveFocus();

    // Shift+Tab wraps backward to last focusable element inside the modal
    await user.tab({ shift: true });
    expect(secondBtn).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
