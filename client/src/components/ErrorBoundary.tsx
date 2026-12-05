import { Component, type PropsWithChildren } from 'react';
import { TriangleAlert } from 'lucide-react';

export class ErrorBoundary extends Component<PropsWithChildren, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      return <main className="fatal-error"><TriangleAlert size={36} aria-hidden="true" /><h1>Trang gặp sự cố.</h1><p>Vui lòng tải lại trang để tiếp tục.</p><button type="button" className="button button-dark" onClick={() => window.location.reload()}>Tải lại trang</button></main>;
    }
    return this.props.children;
  }
}
