import { useState, useRef, useCallback, Children, isValidElement } from 'react';

function GripDotsIcon() {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
      <circle cx="2.5" cy="2.5" r="1.15" />
      <circle cx="7.5" cy="2.5" r="1.15" />
      <circle cx="2.5" cy="8" r="1.15" />
      <circle cx="7.5" cy="8" r="1.15" />
      <circle cx="2.5" cy="13.5" r="1.15" />
      <circle cx="7.5" cy="13.5" r="1.15" />
    </svg>
  );
}

/**
 * Reorderable inspector card stack with a sleek side drag handle on every card.
 * Supports either `items={[{ id, render }]}` or direct JSX `children` with `data-card-id`.
 * Persists user's preferred card order in localStorage.
 */
export default function DraggableCardList({ storageKey, items, children }) {
  const normalizedItems = items
    ? items
    : Children.toArray(children)
        .filter(isValidElement)
        .map((child, idx) => ({
          id: child.props['data-card-id'] || child.key || `card_${idx}`,
          render: () => child,
        }));

  const defaultOrder = normalizedItems.map((it) => it.id);

  const [order, setOrder] = useState(() => {
    try {
      const raw = localStorage.getItem(`gemai_order_${storageKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // Keep valid saved IDs + append any new IDs
          const valid = parsed.filter((id) => defaultOrder.includes(id));
          const missing = defaultOrder.filter((id) => !valid.includes(id));
          return [...valid, ...missing];
        }
      }
    } catch {}
    return defaultOrder;
  });

  const [draggingId, setDraggingId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [overPosition, setOverPosition] = useState('before'); // 'before' | 'after'
  const draggingIdRef = useRef(null);
  const armedIdRef = useRef(null);
  const overIdRef = useRef(null);
  const overPosRef = useRef('before');
  const containerRef = useRef(null);

  const saveOrder = useCallback(
    (next) => {
      setOrder(next);
      try {
        localStorage.setItem(`gemai_order_${storageKey}`, JSON.stringify(next));
      } catch {}
    },
    [storageKey]
  );

  const commitDrop = () => {
    const srcId = draggingIdRef.current;
    const targetId = overIdRef.current;
    const pos = overPosRef.current;
    if (srcId && targetId && srcId !== targetId) {
      const next = order.filter((x) => x !== srcId);
      let idx = next.indexOf(targetId);
      if (idx === -1) idx = next.length;
      else if (pos === 'after') idx += 1;
      next.splice(idx, 0, srcId);
      saveOrder(next);
    }
    draggingIdRef.current = null;
    armedIdRef.current = null;
    overIdRef.current = null;
    setDraggingId(null);
    setOverId(null);
  };

  const handleDragStart = (id, e) => {
    if (armedIdRef.current !== id) {
      e.preventDefault();
      return;
    }
    draggingIdRef.current = id;
    setDraggingId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-gemai-card', id);
  };

  // Container-level dragOver eliminates dead zones in the gaps between cards
  const handleContainerDragOver = (e) => {
    const srcId = draggingIdRef.current;
    if (!srcId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    const container = containerRef.current;
    if (!container) return;
    const cardEls = [...container.querySelectorAll(':scope > [data-drag-item]')];
    if (!cardEls.length) return;

    let bestId = null;
    let bestPos = 'before';
    let bestDist = Infinity;

    for (const el of cardEls) {
      const id = el.dataset.dragItem;
      if (!id || id === srcId) continue;
      const rect = el.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      const dist = Math.abs(e.clientY - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = id;
        bestPos = e.clientY < mid ? 'before' : 'after';
      }
    }

    if (bestId) {
      overIdRef.current = bestId;
      overPosRef.current = bestPos;
      if (overId !== bestId) setOverId(bestId);
      if (overPosition !== bestPos) setOverPosition(bestPos);
    }
  };

  const handleContainerDrop = (e) => {
    if (!draggingIdRef.current) return;
    e.preventDefault();
    commitDrop();
  };

  const handleDragEnd = () => {
    draggingIdRef.current = null;
    armedIdRef.current = null;
    overIdRef.current = null;
    setDraggingId(null);
    setOverId(null);
  };

  const itemMap = new Map(normalizedItems.map((it) => [it.id, it]));
  const orderedItems = order.map((id) => itemMap.get(id)).filter(Boolean);

  return (
    <div
      ref={containerRef}
      onDragOver={handleContainerDragOver}
      onDrop={handleContainerDrop}
      className="space-y-3.5"
    >
      {orderedItems.map((item) => {
        const isDragging = draggingId === item.id;
        const isOver = overId === item.id && draggingId && draggingId !== item.id;

        return (
          <div
            key={item.id}
            data-drag-item={item.id}
            draggable
            onDragStart={(e) => handleDragStart(item.id, e)}
            onDragEnd={handleDragEnd}
            className="relative group/dragcard transition-opacity duration-150"
            style={{ opacity: isDragging ? 0.42 : 1 }}
          >
            {/* Drop indicator line (before) */}
            {isOver && overPosition === 'before' && (
              <div
                className="absolute -top-2 left-3 right-3 h-[2px] rounded-full z-30 pointer-events-none"
                style={{ background: 'var(--fg)' }}
              />
            )}

            <div className="relative flex items-stretch">
              {/* Sleek Side Drag Grip Button */}
              <button
                type="button"
                tabIndex={-1}
                title="Drag to reorder panel"
                aria-label={`Drag ${item.id} panel`}
                onPointerDown={() => {
                  armedIdRef.current = item.id;
                }}
                onPointerUp={() => {
                  if (!draggingIdRef.current) armedIdRef.current = null;
                }}
                onPointerLeave={() => {
                  if (!draggingIdRef.current) armedIdRef.current = null;
                }}
                className="absolute -left-2.5 top-1/2 -translate-y-1/2 z-20 w-5 h-10 rounded-full flex items-center justify-center opacity-0 group-hover/dragcard:opacity-100 focus:opacity-100 transition-all duration-150 cursor-grab active:cursor-grabbing"
                style={{
                  background: 'var(--surface-solid)',
                  border: '1px solid var(--edge-strong)',
                  color: 'var(--fg-muted)',
                  boxShadow: 'inset 0 1px 0 var(--spec-top), 0 4px 12px -4px rgba(0,0,0,0.45)',
                }}
              >
                <GripDotsIcon />
              </button>

              <div className="flex-1 min-w-0">{item.render()}</div>
            </div>

            {/* Drop indicator line (after) */}
            {isOver && overPosition === 'after' && (
              <div
                className="absolute -bottom-2 left-3 right-3 h-[2px] rounded-full z-30 pointer-events-none"
                style={{ background: 'var(--fg)' }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
