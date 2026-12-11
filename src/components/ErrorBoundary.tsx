import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred in the clinic portal.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Wellthera Portal ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          displayMsg = `Cloud Sync Notice (${parsed.operationType || 'read'} on ${parsed.path || 'database'}): ${parsed.error}`;
        }
      } catch {
        // Keep raw error message
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f9f8f5] text-[#332e1e] p-6">
          <div className="max-w-lg w-full rounded-2xl border border-[#e7e3da] bg-white p-6 shadow-md space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-serif text-lg font-bold">
                  Wellthera Portal Recovery
                </h2>
                <p className="text-xs text-[#6e6856]">
                  Your local clinic records remain safely saved in this browser.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f9f8f5] border border-[#e7e3da] text-xs font-mono text-[#554e38] break-words">
              {displayMsg}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-[#686e4a] hover:bg-[#52573a] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload Portal</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
