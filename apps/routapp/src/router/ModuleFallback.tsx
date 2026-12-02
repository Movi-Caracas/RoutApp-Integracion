import { Component, type ErrorInfo, type ReactNode } from 'react';

interface BoundaryProps {
  moduleName: string;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  message: string;
}

export function ModuleLoadingFallback({ label = 'Cargando RoutApp…' }: { label?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--routapp-surface-alt)] text-[var(--routapp-text)] px-6">
      <div className="w-12 h-12 rounded-2xl bg-[#031844] flex items-center justify-center shadow-lg">
        <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
      <div className="text-center">
        <p className="text-sm font-semibold tracking-tight">{label}</p>
        <p className="text-xs text-[var(--routapp-text-muted)] mt-1">Preparando entorno unificado</p>
      </div>
    </div>
  );
}

export class ModuleErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado al cargar el módulo.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[RoutApp:${this.props.moduleName}]`, error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--routapp-surface-alt)] text-[var(--routapp-text)] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--routapp-border)] bg-[var(--routapp-surface)] p-6 shadow-lg space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400">
            Módulo {this.props.moduleName}
          </div>
          <h1 className="text-lg font-bold">No se pudo cargar esta vista</h1>
          <p className="text-sm text-[var(--routapp-text-muted)] break-words">
            {this.state.message}
          </p>
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/login';
              }}
              className="px-4 py-2 rounded-xl text-sm font-semibold border border-[var(--routapp-border)] hover:bg-[var(--routapp-surface-muted)] transition"
            >
              Volver al acceso
            </button>
          </div>
        </div>
      </div>
    );
  }
}
