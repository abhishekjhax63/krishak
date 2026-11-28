import React from 'react';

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
    return { hasError: true, message: error.message || 'Unexpected application error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f5f7f2] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-white p-8 border border-[#103c2d]/15 shadow-sm">
            <h1 className="text-xl font-bold text-[#103c2d]">KRISHAK Error Recovery</h1>
            <p className="mt-2 text-sm text-[#111a15]/80 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-xl bg-[#103c2d] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#16834a]"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
