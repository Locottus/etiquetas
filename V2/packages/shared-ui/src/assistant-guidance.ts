import guidance from '../../shared-contracts/assistant-guidance.json';

export type GuidancePortal = 'customer' | 'admin';
export interface GuidanceControl { id: string; enabled: boolean }

function catalog(portal: GuidancePortal): Record<string, { views: string[]; label: string; description: string }> {
  return guidance[portal];
}

function visible(element: HTMLElement): boolean {
  return element.isConnected && element.getClientRects().length > 0 &&
    !element.closest('[inert], [hidden], [aria-hidden="true"]') &&
    getComputedStyle(element).visibility === 'visible';
}

function elementFor(document: Document, id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-ai-target="${id}"]`);
}

export function guidanceControls(document: Document, portal: GuidancePortal, view: string): GuidanceControl[] {
  return Object.entries(catalog(portal))
    .filter(([id, entry]) => entry.views.includes(view) && !!elementFor(document, id) && visible(elementFor(document, id)!))
    .map(([id]) => {
      const element = elementFor(document, id)!;
      return { id, enabled: !element.matches(':disabled, [aria-disabled="true"]') };
    });
}

export function guidanceLabel(portal: GuidancePortal, id: string): string | null {
  return Object.hasOwn(catalog(portal), id) ? catalog(portal)[id].label : null;
}

let highlighted: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export function clearGuidance(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  highlighted?.classList.remove('ai-guidance-highlight');
  highlighted = null;
}

export function highlightGuidance(document: Document, portal: GuidancePortal, view: string, id: string): boolean {
  if (!guidanceControls(document, portal, view).some((control) => control.id === id)) return false;
  const element = elementFor(document, id);
  if (!element) return false;
  clearGuidance();
  highlighted = element;
  element.classList.add('ai-guidance-highlight');
  element.scrollIntoView({ behavior: 'auto', block: 'start', inline: 'nearest' });
  timer = setTimeout(clearGuidance, 10000);
  return true;
}
