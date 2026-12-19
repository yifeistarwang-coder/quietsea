import { useEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Quote } from 'lucide-react';

export function QuoteSelection({ container, onQuote }: {
  container: RefObject<HTMLDivElement | null>;
  onQuote: (text: string) => void;
}) {
  const [selection, setSelection] = useState<{ text: string; left: number; top: number } | null>(null);
  useEffect(() => {
    const hide = () => setSelection(null);
    const update = () => {
      const selected = window.getSelection();
      if (!selected || selected.isCollapsed || !selected.rangeCount) return hide();
      const range = selected.getRangeAt(0);
      const node = range.commonAncestorContainer;
      const element = node instanceof Element ? node : node.parentElement;
      const body = element?.closest('.bm-md, .bm-text, .old-chat-md');
      const text = selected.toString().trim();
      if (!body || !container.current?.contains(body) || !text) return hide();
      const rects = range.getClientRects();
      const rect = selected.focusNode === range.startContainer && selected.focusOffset === range.startOffset
        ? rects[0] : rects[rects.length - 1];
      const bounds = container.current.getBoundingClientRect();
      if (!rect || rect.bottom < bounds.top || rect.top > bounds.bottom) return hide();
      const left = Math.max(8, Math.min(window.innerWidth - 88, rect.left + rect.width / 2 - 40));
      const top = rect.bottom + 48 < window.innerHeight ? rect.bottom + 7 : Math.max(6, rect.top - 42);
      setSelection({ text, left, top });
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    document.addEventListener('selectionchange', update);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', hide);
    };
  }, [container]);

  return selection && createPortal(
    <button type="button" className="chat-quote-action"
      style={{ left: selection.left, top: selection.top }}
      onPointerDown={e => e.preventDefault()}
      onClick={() => {
        onQuote(selection.text);
        window.getSelection()?.removeAllRanges();
        setSelection(null);
      }}>
      <Quote size={14} />引用
    </button>, document.body,
  );
}

// Keep the quote in the normal message payload so existing chat history and APIs retain it.
export function withQuote(quote: string, draft: string) {
  return quote ? '【引用】\n> ' + quote.replaceAll('\n', '\n> ') + '\n\n' + draft.trim() : draft.trim();
}

export function UserMessage({ text }: { text: string }) {
  const [block, ...rest] = text.split('\n\n');
  const quoted = block.startsWith('【引用】\n> ') && rest.length > 0;
  return <div className="bm-text">
    {quoted && <blockquote className="chat-quote">{block.split('\n').slice(1).map(line => line.replace(/^> /, '')).join('\n')}</blockquote>}
    {quoted ? rest.join('\n\n') : text}
  </div>;
}
