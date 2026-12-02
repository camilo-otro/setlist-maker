import type { ReactNode } from 'react';
import { Modal } from '../components/Modal';

/**
 * Where a step of the band's forms is shown: a dialog on the band page, or a page of the welcome
 * screen. The forms own their title and whether they're busy; the frame decides how that looks.
 * Forms call it as a function, not as a component, so typing doesn't remount their fields.
 */
export type Frame = (props: { title: string; busy: boolean; children: ReactNode }) => ReactNode;

/** Shows a form in a dialog that closes with `onClose`, except while busy. */
export function modalFrame(onClose: () => void): Frame {
  return ({ title, busy, children }) => (
    <Modal title={title} onClose={onClose} busy={busy}>
      {children}
    </Modal>
  );
}
