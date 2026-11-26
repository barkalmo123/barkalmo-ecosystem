import "../../../../src/auth/supabase-browser.js";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

class StudioErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Barkalmo UI crashed:", error, info?.componentStack || "");
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ minHeight: "100vh", boxSizing: "border-box", padding: 32, background: "#080D17", color: "#E7EDF7", fontFamily: "system-ui, sans-serif" }}>
          <h1>Barkalmo Code Studio recovered from a page error</h1>
          <p>The interface hit an unexpected error. Your local project data has not been intentionally cleared.</p>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", padding: 16, background: "#111B2A", border: "1px solid #34445F", borderRadius: 8, color: "#FFB4B4" }}>{String(this.state.error?.stack || this.state.error)}</pre>
          <button onClick={() => window.location.reload()} style={{ padding: "10px 16px", borderRadius: 6, border: 0, background: "#526CF5", color: "white", cursor: "pointer" }}>Reload Studio</button>
        </main>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <StudioErrorBoundary>
      <App />
    </StudioErrorBoundary>
  </React.StrictMode>
);
