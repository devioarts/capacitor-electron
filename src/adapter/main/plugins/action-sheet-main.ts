// Electron implementation of @capacitor/action-sheet
import { dialog } from 'electron';
import { getMainWindow, registerPlugin, type AnyRecord } from '../capacitor-plugin-ipc.js';

/**
 * Electron implementation of the Capacitor ActionSheet plugin.
 *
 * Uses `dialog.showMessageBox` — a native OS dialog with a button per option.
 *
 * Limitations:
 * - DESTRUCTIVE style is indicated with a "⚠ " prefix (Electron dialogs have no red buttons).
 * - Dismissing the dialog returns the CANCEL option's index, or -1 with `canceled: true` without one.
 */
class ActionSheet {
  async showActions(opts: AnyRecord): Promise<{ index: number; canceled: boolean }> {
    const title   = (opts['title']   as string | undefined) ?? '';
    const message = (opts['message'] as string | undefined) ?? '';
    const options = (opts['options'] as Array<{ title: string; style?: string }> | undefined) ?? [];

    const buttons  = options.map(o => (o.style === 'DESTRUCTIVE' ? `⚠ ${o.title}` : o.title));
    const cancelId = options.findIndex(o => o.style === 'CANCEL');

    const win  = getMainWindow();
    const base = {
      type:     'question' as const,
      title,
      message,
      buttons,
      // Without this Electron reports a dismissed dialog as button 0, which may be "Delete".
      cancelId: cancelId >= 0 ? cancelId : options.length,
    };

    const { response } = win
      ? await dialog.showMessageBox(win, base)
      : await dialog.showMessageBox(base);

    const canceled = response >= options.length;
    return { index: canceled ? -1 : response, canceled };
  }
}

registerPlugin('ActionSheet', new ActionSheet() as unknown as AnyRecord, ['showActions']);
