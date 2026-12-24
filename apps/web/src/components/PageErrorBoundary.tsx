/**
 * @file PageErrorBoundary.tsx
 * @description Shows a message in place of a page that failed. Without it React removes the
 * whole app, header and navigation included, and leaves an empty screen.
 */

import { Component, type ReactNode } from "react";
import { tx, useLanguage } from "../i18n";
import { PageFileError } from "../utils/lazyPage";
import { PageMessage } from "./PageMessage";

function PageError({ error }: { error: unknown }) {
  useLanguage();
  return (
    <PageMessage
      role="alert"
      title={tx("This page could not be opened")}
      text={
        error instanceof PageFileError
          ? tx("It did not finish loading. Check your connection and try again.")
          : tx("Something went wrong on our side. The rest of the app still works.")
      }
    >
      <button type="button" className="primary-button" onClick={() => window.location.reload()}>
        {tx("Reload")}
      </button>
    </PageMessage>
  );
}

export class PageErrorBoundary extends Component<
  { pathname: string; children: ReactNode },
  { failure: { error: unknown } | null }
> {
  state: { failure: { error: unknown } | null } = { failure: null };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error } };
  }

  componentDidUpdate(previous: { pathname: string }) {
    // Another page: the failure was not its own.
    if (this.state.failure && previous.pathname !== this.props.pathname) this.setState({ failure: null });
  }

  render() {
    return this.state.failure ? <PageError error={this.state.failure.error} /> : this.props.children;
  }
}
