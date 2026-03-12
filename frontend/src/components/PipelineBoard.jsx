import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, GripVertical, Mail, Pencil, Plus, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import { useState } from 'react';
import { formatCurrencyINR, getDaysSince } from '../utils/formatters';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STAGE_META = {
  Discovery:     { color: '#6366f1', bg: 'rgba(99,102,241,0.08)',   border: 'rgba(99,102,241,0.2)'   },
  Discussion:    { color: '#3b82f6', bg: 'rgba(59,130,246,0.08)',   border: 'rgba(59,130,246,0.2)'   },
  Proposal:      { color: '#f59e0b', bg: 'rgba(245,158,11,0.08)',   border: 'rgba(245,158,11,0.2)'   },
  Negotiation:   { color: '#f97316', bg: 'rgba(249,115,22,0.08)',   border: 'rgba(249,115,22,0.2)'   },
  'Closed Won':  { color: '#10b981', bg: 'rgba(16,185,129,0.08)',   border: 'rgba(16,185,129,0.2)'   },
  'Closed Lost': { color: '#94a3b8', bg: 'rgba(148,163,184,0.08)', border: 'rgba(148,163,184,0.2)' },
};

function getMomentum(opportunity) {
  if (opportunity.stage === 'Closed Won' || opportunity.stage === 'Closed Lost') return null;
  const days = getDaysSince(opportunity.stageEnteredAt || opportunity.createdAt);
  if (days <= 2)  return { emoji: '🔥', label: 'Hot',    color: '#ef4444' };
  if (days <= 7)  return { emoji: '⚡', label: 'Active', color: '#f59e0b' };
  return            { emoji: '❄️', label: 'Cold',   color: '#94a3b8' };
}

// ─── Deal Card ────────────────────────────────────────────────────────────────

function DealCard({
  opportunity,
  resolveOrganizationName,
  resolveOwnerName,
  getOverdueDays,
  getStaleDays,
  onMarkWon,
  onMarkLost,
  onEmail,
  onEdit,
  onCompanyClick,
  onOpenDeal,
  isDragging = false,
  isDragOverlay = false,
}) {
  const overdueDays = getOverdueDays?.(opportunity) ?? 0;
  const staleDays   = getStaleDays?.(opportunity)   ?? 0;
  const momentum    = getMomentum(opportunity);
  const meta        = STAGE_META[opportunity.stage] || STAGE_META.Discussion;
  const isClosed    = opportunity.stage === 'Closed Won' || opportunity.stage === 'Closed Lost';

  return (
    <div
      className="pipeline-deal-card"
      style={{
        opacity:    isDragging    ? 0.4  : 1,
        transform:  isDragOverlay ? 'scale(1.03)' : undefined,
        boxShadow:  isDragOverlay
          ? '0 16px 40px rgba(0,0,0,0.18)'
          : undefined,
        transition: isDragOverlay ? 'none' : 'box-shadow 150ms, transform 150ms',
      }}
    >
      {/* Top row */}
      <div className="flex items-start gap-2">
        <div className="pipeline-drag-handle" aria-hidden>
          <GripVertical size={13} />
        </div>
        <div className="min-w-0 flex-1">
          {onOpenDeal ? (
            <button
              type="button"
              className="pipeline-card-title pipeline-card-title-link"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onOpenDeal(opportunity);
              }}
            >
              {opportunity.opportunityName}
            </button>
          ) : (
            <p className="pipeline-card-title">{opportunity.opportunityName}</p>
          )}
          {opportunity.organization && onCompanyClick ? (
            <button
              type="button"
              className="pipeline-card-company pipeline-card-company-link"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onCompanyClick(opportunity.organization);
              }}
            >
              {resolveOrganizationName(opportunity.organization)}
            </button>
          ) : (
            <p className="pipeline-card-company">{resolveOrganizationName(opportunity.organization)}</p>
          )}
        </div>
        {momentum && (
          <span
            className="pipeline-momentum-badge"
            style={{ color: momentum.color, background: `${momentum.color}18` }}
            title={momentum.label}
          >
            {momentum.emoji}
          </span>
        )}
      </div>

      {/* Value */}
      <p className="pipeline-card-value">{formatCurrencyINR(opportunity.value)}</p>

      {/* Meta row */}
      <div className="pipeline-card-meta">
        <span>👤 {resolveOwnerName(opportunity.assignedOwner)}</span>
        <span style={{ color: staleDays > 7 ? '#f59e0b' : undefined }}>
          {staleDays === 0 ? 'Active today' : `${staleDays}d inactive`}
        </span>
      </div>

      {/* Badges */}
      {(overdueDays > 0 || staleDays > 14 || opportunity.lostReason) && (
        <div className="pipeline-card-badges">
          {overdueDays > 0    && <span className="pipeline-badge pipeline-badge-danger">{overdueDays}d overdue</span>}
          {staleDays > 14     && <span className="pipeline-badge pipeline-badge-warn">Stale</span>}
          {opportunity.lostReason && <span className="pipeline-badge pipeline-badge-neutral">Lost: {opportunity.lostReason}</span>}
        </div>
      )}

      {/* Stage chip */}
      <div className="mt-3">
        <span
          className="pipeline-stage-chip"
          style={{ color: meta.color, background: meta.bg, border: `1px solid ${meta.border}` }}
        >
          {opportunity.stage}
        </span>
      </div>

      {/* Actions */}
      <div className="pipeline-card-actions">
        {onOpenDeal ? (
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpenDeal(opportunity);
            }}
            className="pipeline-action-btn pipeline-action-view"
            title="View deal"
          >
            <Eye size={12} /> View
          </button>
        ) : null}
        {!isClosed && (
          <>
            <button type="button" onClick={() => onMarkWon(opportunity)} className="pipeline-action-btn pipeline-action-won" title="Mark Won">
              <TrendingUp size={12} /> Won
            </button>
            <button type="button" onClick={() => onMarkLost(opportunity)} className="pipeline-action-btn pipeline-action-lost" title="Mark Lost">
              <TrendingDown size={12} /> Lost
            </button>
          </>
        )}
        <button type="button" onClick={() => onEmail(opportunity)} className="pipeline-action-btn pipeline-action-email" title="Email">
          <Mail size={12} /> Email
        </button>
        <button type="button" onClick={() => onEdit(opportunity)} className="pipeline-action-btn pipeline-action-edit" title="Edit">
          <Pencil size={12} /> Edit
        </button>
      </div>

      {/* Smart follow-up suggestion */}
      {!isClosed && staleDays >= 3 && (
        <div className="pipeline-smart-suggestion">
          <Zap size={11} style={{ color: '#7c3aed', flexShrink: 0 }} />
          <span>Create follow-up in 3 days?</span>
        </div>
      )}
    </div>
  );
}

// ─── Sortable Deal Card (wraps DealCard with dnd-kit) ─────────────────────────

function SortableDealCard({ opportunity, columnId, ...rest }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: opportunity.id,
    data: { columnId, opportunity },
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
    >
      <DealCard opportunity={opportunity} isDragging={isDragging} {...rest} />
    </div>
  );
}

// ─── Kanban Column ────────────────────────────────────────────────────────────

function KanbanColumn({ column, isOver, onAddDeal, children }) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const totalValue = column.items.reduce((sum, o) => sum + Number(o.value || 0), 0);
  const isLost = column.id === 'lost';

  return (
    <div
      className={`pipeline-column${isLost ? ' pipeline-column-lost' : ''}`}
      style={{
        outline: isOver ? '2px solid var(--accent)' : undefined,
        outlineOffset: isOver ? '-2px' : undefined,
        background: isOver ? 'rgba(99,102,241,0.04)' : undefined,
        transition: 'outline 120ms, background 120ms',
      }}
    >
      {/* Column header */}
      <div className="pipeline-column-header">
        <div className="flex items-center gap-2 min-w-0">
          <span className="pipeline-column-title">{column.title}</span>
          <span className="pipeline-column-count">{column.items.length}</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {totalValue > 0 && (
            <span className="pipeline-column-value">{formatCurrencyINR(totalValue)}</span>
          )}
          <button
            type="button"
            className="pipeline-col-add-btn"
            onClick={() => onAddDeal?.(column.stages[0])}
            title={`Add deal to ${column.title}`}
          >
            <Plus size={11} />
          </button>
        </div>
      </div>

      {/* Drop zone / cards */}
      <div ref={setNodeRef} className="pipeline-column-body">
        {children}
        {!column.items.length && (
          <div className="pipeline-empty-drop">
            Drop a deal here
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PipelineBoard ────────────────────────────────────────────────────────────

export default function PipelineBoard({
  columns,
  resolveOrganizationName,
  resolveOwnerName,
  onStageChange,
  getOverdueDays,
  getStaleDays,
  onEmail,
  onEdit,
  onOpenDeal,
  onAddDeal,
  onCompanyClick,
}) {
  const [activeOpportunity, setActiveOpportunity] = useState(null);
  const [overId, setOverId] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  // Build lookup: opportunityId → columnId
  const itemToColumn = {};
  columns.forEach((col) => col.items.forEach((item) => { itemToColumn[item.id] = col.id; }));

  const handleDragStart = ({ active }) => {
    const opp = columns.flatMap((c) => c.items).find((o) => o.id === active.id);
    setActiveOpportunity(opp || null);
  };

  const handleDragOver = ({ over }) => {
    setOverId(over?.id ?? null);
  };

  const handleDragEnd = ({ active, over }) => {
    setActiveOpportunity(null);
    setOverId(null);
    if (!over) return;

    const sourceColId = itemToColumn[active.id];
    // over.id can be a card id or a column id
    const targetColId = itemToColumn[over.id] || over.id;

    const sourceCol = columns.find((c) => c.id === sourceColId);
    const targetCol = columns.find((c) => c.id === targetColId);
    if (!sourceCol || !targetCol || sourceColId === targetColId) return;

    // All stages in target column — pick last stage of target group
    const targetStage = targetCol.stages[targetCol.stages.length - 1];
    const opp = sourceCol.items.find((o) => o.id === active.id);
    if (opp) onStageChange(opp, targetStage);
  };

  // Determine which column is being hovered for highlight
  const getOverColumnId = () => {
    if (!overId) return null;
    if (columns.find((c) => c.id === overId)) return overId;
    return itemToColumn[overId] || null;
  };
  const overColumnId = getOverColumnId();

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="pipeline-board">
        {columns.map((column) => (
          <SortableContext
            key={column.id}
            id={column.id}
            items={column.items.map((o) => o.id)}
            strategy={verticalListSortingStrategy}
          >
            <KanbanColumn column={column} isOver={overColumnId === column.id} onAddDeal={onAddDeal}>
              {column.items.map((opportunity) => (
                <SortableDealCard
                  key={opportunity.id}
                  opportunity={opportunity}
                  columnId={column.id}
                  resolveOrganizationName={resolveOrganizationName}
                  resolveOwnerName={resolveOwnerName}
                  getOverdueDays={getOverdueDays}
                  getStaleDays={getStaleDays}
                  onMarkWon={(opp) => onStageChange(opp, 'Closed Won')}
                  onMarkLost={(opp) => onStageChange(opp, 'Closed Lost')}
                  onEmail={onEmail || (() => {})}
                  onEdit={onEdit || (() => {})}
                  onOpenDeal={onOpenDeal || null}
                  onCompanyClick={onCompanyClick}
                />
              ))}
            </KanbanColumn>
          </SortableContext>
        ))}
      </div>

      <DragOverlay dropAnimation={{ duration: 200, easing: 'cubic-bezier(0.18,0.67,0.6,1.22)' }}>
        {activeOpportunity ? (
          <DealCard
            opportunity={activeOpportunity}
            resolveOrganizationName={resolveOrganizationName}
            resolveOwnerName={resolveOwnerName}
            getOverdueDays={getOverdueDays}
            getStaleDays={getStaleDays}
            onMarkWon={() => {}}
            onMarkLost={() => {}}
            onEmail={() => {}}
            onEdit={() => {}}
            isDragOverlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
