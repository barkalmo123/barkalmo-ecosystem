//! Unified execution gateway for Barkalmo-managed language runtimes.
//!
//! This is the single native entry point. Language adapters remain implementation
//! details in executor.rs; callers do not select or spawn toolchains themselves.
//! Runtime binaries are resolved only from Barkalmo-managed packs.

use crate::executor::{self, ExecutionResult};

const MAX_SOURCE_BYTES: usize = 1_048_576;

/// Execute source through the unified managed-runtime gateway.
pub fn execute(language: &str, source: &str) -> Result<ExecutionResult, String> {
    let language = language.trim().to_ascii_lowercase();
    if language.is_empty() {
        return Err("Select a programming language before running code.".into());
    }
    if source.as_bytes().len() > MAX_SOURCE_BYTES {
        return Err("Source exceeds Barkalmo's 1 MiB per-run limit.".into());
    }
    if source.contains('\0') {
        return Err("Source contains a NUL byte and cannot be executed.".into());
    }

    // The executor uses Barkalmo-owned runtime directories only. Unknown or
    // unavailable adapters return a diagnostic rather than falling back to PATH.
    executor::execute(&language, source)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_language() {
        assert!(execute("  ", "print('hello')").is_err());
    }

    #[test]
    fn rejects_oversized_source() {
        let source = "x".repeat(MAX_SOURCE_BYTES + 1);
        assert!(execute("python", &source).is_err());
    }

    #[test]
    fn rejects_nul_bytes() {
        assert!(execute("python", "print('a')\0").is_err());
    }
}
