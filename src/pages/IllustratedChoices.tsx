import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Choice = { id: string; nameUk: string };
type Props<T extends Choice> = {
  entries: readonly T[];
  selectedId?: string;
  title: string;
  image: (entry: T) => string | undefined;
  describe: (entry: T) => ReactNode;
  onSelect: (entry: T) => void;
};

export function IllustratedChoices<T extends Choice>({ entries, selectedId, title, image, describe, onSelect }: Props<T>) {
  const row = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [query, setQuery] = useState('');
  const [tip, setTip] = useState<{ entry: T; x: number }>();
  const tipId = useId();
  const filtered = entries.filter(e => e.nameUk.toLowerCase().includes(query.trim().toLowerCase()));
  const cancel = () => window.clearTimeout(timer.current);
  function hide() { cancel(); setTip(undefined); }
  function show(entry: T, button: HTMLElement) {
    cancel();
    const rect = button.getBoundingClientRect();
    setTip({ entry, x: rect.left + rect.width / 2 - row.current!.getBoundingClientRect().left });
  }

  useEffect(() => {
    const el = row.current!;
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0 || (event.deltaY > 0 ? el.scrollLeft >= max - 1 : el.scrollLeft <= 1)) return;
      event.preventDefault();
      el.scrollLeft += event.deltaY * (event.deltaMode ? 30 : 1);
    }
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { cancel(); el.removeEventListener('wheel', wheel); };
  }, []);

  useEffect(() => {
    const el = row.current!;
    function reveal() {
      const active = el.querySelector<HTMLElement>('[aria-pressed=true]');
      if (!active || query) { el.scrollLeft = 0; return; }
      if (active.offsetLeft < el.scrollLeft || active.offsetLeft + active.offsetWidth > el.scrollLeft + el.clientWidth)
        el.scrollLeft = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
    }
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    return () => observer.disconnect();
  }, [query, selectedId]);

  return <div className="illustrated-choices" onKeyDown={event => { if (event.key === 'Escape') hide(); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) hide(); }}>
    {entries.length > 8 && <input type="search" aria-label="Пошук за назвою" placeholder="Пошук за назвою"
      value={query} onChange={event => { hide(); setQuery(event.target.value); }}/>}
    <div className="illustrated-track">
      {tip && <div role="tooltip" id={tipId} key={tip.entry.id} className="illustrated-tip"
        style={{ '--anchor': tip.x + 'px' } as CSSProperties}>
        <strong>{tip.entry.nameUk}</strong>{describe(tip.entry)}
      </div>}
      <div className="illustrated-row" role="group" aria-label={title} ref={row}
        onScroll={() => {
          const focused = document.activeElement;
          if (focused instanceof HTMLButtonElement && row.current?.contains(focused) && focused.matches(':focus-visible')) {
            const item = filtered[Number(focused.dataset.index)];
            if (item && tip) show(item, focused);
          } else hide();
        }} onPointerDown={event => {
          drag.current = event.pointerType === 'mouse' && event.button === 0
            ? { x: event.clientX, left: event.currentTarget.scrollLeft, moved: false } : null;
        }}
        onPointerMove={event => {
          const start = drag.current;
          const el = event.currentTarget;
          if (!start || !event.buttons || el.scrollWidth <= el.clientWidth) return;
          const distance = start.x - event.clientX;
          if (!start.moved && Math.abs(distance) < 6) return;
          start.moved = true;
          el.setPointerCapture(event.pointerId);
          el.scrollLeft = start.left + distance;
        }}
        onPointerCancel={() => { drag.current = null; hide(); }}>
        {filtered.map((entry, index) => {
          const src = image(entry);
          return <button key={entry.id} data-index={index} type="button" aria-label={`Обрати ${title}: ${entry.nameUk}`}
            aria-pressed={entry.id === selectedId} aria-describedby={tip?.entry === entry ? tipId : undefined}
            onPointerEnter={event => {
              if (event.pointerType !== 'mouse' || event.buttons) return;
              const button = event.currentTarget;
              cancel();
              timer.current = window.setTimeout(() => show(entry, button), 800);
            }}
            onPointerLeave={event => { if (event.pointerType === 'mouse') hide(); }}
            onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show(entry, event.currentTarget); }}
            onClick={event => {
              if (event.detail && drag.current?.moved) return;
              show(entry, event.currentTarget);
              if (entry.id !== selectedId) onSelect(entry);
            }}>
            {src && <img src={src} alt="" loading="lazy" draggable={false}/>}
            <strong>{entry.nameUk}</strong>
          </button>;
        })}
      </div>
      {!filtered.length && <p role="status">Нічого не знайдено</p>}
    </div>
  </div>;
}
