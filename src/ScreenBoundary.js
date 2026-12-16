import { Component, Suspense } from 'react';

// Keep navigation available while a screen downloads, and allow recovery if a
// previously opened browser tab requests a chunk that is no longer available.
export default class ScreenBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (this.state.failed) return <div className="form-error" role="alert">
      <p>This screen could not open. Reload the page to try again.</p>
      <button type="button" onClick={() => window.location.reload()}>Reload page</button>
    </div>;
    return <Suspense fallback={<p className="screen-loading" role="status">Opening workspace…</p>}>
      {this.props.children}
    </Suspense>;
  }
}
