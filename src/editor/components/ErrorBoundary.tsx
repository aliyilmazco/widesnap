import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "@/shared/i18n";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Editor ErrorBoundary]", error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        className="error-boundary"
        role="alert"
        aria-labelledby="editor-error-title"
      >
        <div className="error-boundary-card">
          <div className="error-boundary-icon" aria-hidden="true">!</div>
          <h1 id="editor-error-title" className="error-boundary-title">
            {t("somethingWentWrong")}
          </h1>
          <div className="error-boundary-message">
            {this.state.error?.message || t("unexpectedEditorError")}
          </div>
          <button
            type="button"
            className="error-boundary-btn"
            onClick={this.handleReload}
          >
            {t("reloadEditor")}
          </button>
        </div>
      </div>
    );
  }
}
