import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, SearchX, ShieldAlert } from 'lucide-react';

interface StateBoxProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

function StateBox({ icon, title, description, action }: StateBoxProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
      <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">{description}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-5 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function EmptyOrdersState({ onCreateOrder }: { onCreateOrder?: () => void }) {
  return (
    <StateBox
      icon={<Inbox className="w-5 h-5" />}
      title="No orders found"
      description="Orders matching your current status or search criteria will appear here once placed."
      action={onCreateOrder ? { label: 'Create Order', onClick: onCreateOrder } : undefined}
    />
  );
}

export function NoResultsState({
  title = 'No matching results',
  description = 'Try clearing your search query or adjusting the active filters.',
  onReset,
}: {
  title?: string;
  description?: string;
  onReset?: () => void;
}) {
  return (
    <StateBox
      icon={<SearchX className="w-5 h-5" />}
      title={title}
      description={description}
      action={onReset ? { label: 'Reset Filters', onClick: onReset } : undefined}
    />
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <StateBox
      icon={<AlertTriangle className="w-5 h-5 text-red-600" />}
      title="Unable to load data"
      description={message}
      action={onRetry ? { label: 'Try Again', onClick: onRetry } : undefined}
    />
  );
}

export function AccessDeniedState({ onBack }: { onBack: () => void }) {
  return (
    <StateBox
      icon={<ShieldAlert className="w-5 h-5 text-red-600" />}
      title="Access Denied"
      description="This section is restricted to administrators. Sign in with an admin account to manage staff roles and permissions."
      action={{ label: 'Return to Dashboard', onClick: onBack }}
    />
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3.5 flex items-center justify-between gap-4 animate-pulse">
            <div className="flex items-center gap-3 flex-1">
              <div className="w-10 h-10 bg-slate-100 rounded-md shrink-0" />
              <div className="space-y-2 flex-1 max-w-xs">
                <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
              </div>
            </div>
            <div className="h-3.5 bg-slate-100 rounded w-20" />
            <div className="h-3.5 bg-slate-100 rounded w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
