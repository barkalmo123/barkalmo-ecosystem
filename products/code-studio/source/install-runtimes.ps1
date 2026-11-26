# Installs the toolchains Barkalmo Code Studio can run (Windows 10/11, needs winget).
# Run in PowerShell:  powershell -ExecutionPolicy Bypass -File .\install-runtimes.ps1
# Then RESTART Barkalmo so it sees the new PATH.
# VBA needs nothing: it runs through cscript, which ships with Windows.

$packages = [ordered]@{
  "Python"     = "Python.Python.3.12"
  "Node.js"    = "OpenJS.NodeJS.LTS"
  "R"          = "RProject.R"
  "Java (JDK)" = "EclipseAdoptium.Temurin.21.JDK"
  "Go"         = "GoLang.Go"
  "Rust"       = "Rustlang.Rustup"
  ".NET SDK"   = "Microsoft.DotNet.SDK.8"
  "PHP"        = "PHP.PHP.8.3"
  "Ruby"       = "RubyInstallerTeam.Ruby.3.3"
  "C/C++ (GCC)" = "BrechtSanders.WinLibs.POSIX.UCRT"
  "Dart"       = "Google.DartSDK"
  "Swift"      = "Swift.Toolchain"
  "Kotlin"     = "JetBrains.Kotlin.Compiler"
}

foreach ($name in $packages.Keys) {
  Write-Host "`n== $name ($($packages[$name])) =="
  winget install --id $packages[$name] -e --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) {
    Write-Host "  Could not install via winget (it may already be installed, or the id changed)." -ForegroundColor Yellow
  }
}

if (Get-Command npm -ErrorAction SilentlyContinue) {
  Write-Host "`n== TypeScript runner (tsx) =="
  npm install -g tsx
}

Write-Host "`nDone. Close and reopen Barkalmo (and any terminals) so the new tools are found."
