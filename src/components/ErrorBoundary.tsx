import { Component, type ReactNode } from 'react';
import { Button, Notice } from './ui.tsx';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="p-6">
        <Notice tone="danger" title="This screen ran into a problem">
          <p>Your plans are saved.</p>
          <Button size="sm" className="mt-2" onClick={() => location.reload()}>Reload</Button>
        </Notice>
      </div>
    );
  }
}
