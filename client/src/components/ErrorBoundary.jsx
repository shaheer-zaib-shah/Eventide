// Catches rendering errors in the page it wraps and shows a way out instead of
// a blank white screen (SDS 7.5). Styling comes with the chosen UI design.
import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div role="alert">
        <h1>This page hit a problem</h1>
        <p>Something went wrong while showing this page. Your data is safe.</p>
        <button type="button" className="btn btn-plain btn-small" onClick={this.handleReload}>
          Reload page
        </button>
      </div>
    );
  }
}
