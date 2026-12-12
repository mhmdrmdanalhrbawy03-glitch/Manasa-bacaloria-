import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'حدث خطأ غير متوقع.' };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-900">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-bold text-slate-900">تعذر عرض هذا الجزء مؤقتاً</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              تم احتواء الخطأ بأمان لحماية بياناتك وجلستك. يمكنك إعادة المحاولة أو تحديث الشاشة.
            </p>
            <div className="text-xs font-mono-num bg-slate-100 p-3 rounded-lg text-slate-700 overflow-auto max-h-28">
              {this.state.message}
            </div>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-xl hover:bg-slate-800 transition-colors"
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
