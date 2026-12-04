import { useEffect, useMemo, useState } from "react";
import Editor from "@monaco-editor/react";
import React, {useRef} from "react";

import {
  Files,
  FolderOpen,
  FolderPlus,
  FilePlus,
  Search,
  GitBranch,
  Play,
  Square,
  Save,
  Settings,
  Terminal,
  ChevronDown,
  ChevronRight,
  X,
  Plus,
  RefreshCw,
  MoreHorizontal,
  WifiOff,
  CheckCircle2,
  Code2,
  Cloud,
  Upload,
  Download,
  Printer,
  Link2,
  FileSpreadsheet,
  BarChart3,
  ExternalLink,
} from "lucide-react";

import {
  isNativeApp,
  pingBarkalmo,
  getRuntimes,
  installLanguage as nativeInstallLanguage,
  getInstallStatus,
} from "./lib/tauri";

import "./App.css";
import "./ecosystem-theme.css";
import * as cloudApi from "./lib/cloud.js";


const LANGUAGES = [
  {
    id: "python",
    name: "Python",
    extension: ".py",
    monaco: "python",
    icon: "PY",
  },
  {
    id: "javascript",
    name: "JavaScript",
    extension: ".js",
    monaco: "javascript",
    icon: "JS",
  },
  {
    id: "typescript",
    name: "TypeScript",
    extension: ".ts",
    monaco: "typescript",
    icon: "TS",
  },
  {
    id: "java",
    name: "Java",
    extension: ".java",
    monaco: "java",
    icon: "JV",
  },
  {
    id: "c",
    name: "C",
    extension: ".c",
    monaco: "c",
    icon: "C",
  },
  {
    id: "cpp",
    name: "C++",
    extension: ".cpp",
    monaco: "cpp",
    icon: "C++",
  },
  {
    id: "csharp",
    name: "C#",
    extension: ".cs",
    monaco: "csharp",
    icon: "C#",
  },
  {
    id: "go",
    name: "Go",
    extension: ".go",
    monaco: "go",
    icon: "GO",
  },
  {
    id: "rust",
    name: "Rust",
    extension: ".rs",
    monaco: "rust",
    icon: "RS",
  },
  {
    id: "php",
    name: "PHP",
    extension: ".php",
    monaco: "php",
    icon: "PHP",
  },
  {
    id: "ruby",
    name: "Ruby",
    extension: ".rb",
    monaco: "ruby",
    icon: "RB",
  },
  {
    id: "kotlin",
    name: "Kotlin",
    extension: ".kt",
    monaco: "kotlin",
    icon: "KT",
  },
  {
    id: "swift",
    name: "Swift",
    extension: ".swift",
    monaco: "swift",
    icon: "SW",
  },
  {
    id: "dart",
    name: "Dart",
    extension: ".dart",
    monaco: "dart",
    icon: "DT",
  },
  {
    id: "r",
    name: "R",
    extension: ".R",
    monaco: "r",
    icon: "R",
  },
  {
    id: "stata",
    name: "Stata",
    extension: ".do",
    monaco: "plaintext",
    icon: "ST",
  },
  {
    id: "sql",
    name: "SQL",
    extension: ".sql",
    monaco: "sql",
    icon: "SQL",
  },
  {
    id: "julia",
    name: "Julia",
    extension: ".jl",
    monaco: "julia",
    icon: "JL",
  },
  {
    id: "matlab",
    name: "MATLAB",
    extension: ".m",
    monaco: "matlab",
    icon: "MAT",
  },
  {
    id: "bash",
    name: "Shell",
    extension: ".sh",
    monaco: "shell",
    icon: "SH",
  },
  {
    id: "powershell",
    name: "PowerShell",
    extension: ".ps1",
    monaco: "powershell",
    icon: "PS",
  },
  {
    id: "html",
    name: "HTML",
    extension: ".html",
    monaco: "html",
    icon: "HT",
  },
  {
    id: "css",
    name: "CSS",
    extension: ".css",
    monaco: "css",
    icon: "CS",
  },
  {
    id: "vba",
    name: "VBA",
    extension: ".vba",
    monaco: "vb",
    icon: "VB",
  },
  {
    id: "perl",
    name: "Perl",
    extension: ".pl",
    monaco: "perl",
    icon: "PL",
    runtimePlanned: true,
  },
  {
    id: "lua",
    name: "Lua",
    extension: ".lua",
    monaco: "lua",
    icon: "LU",
    runtimePlanned: true,
  },
  {
    id: "fortran",
    name: "Fortran",
    extension: ".f90",
    monaco: "plaintext",
    icon: "F",
    runtimePlanned: true,
  },
  {
    id: "objective-c",
    name: "Objective-C",
    extension: ".m",
    monaco: "objective-c",
    icon: "OBJC",
    runtimePlanned: true,
  },
  {
    id: "scala",
    name: "Scala",
    extension: ".scala",
    monaco: "plaintext",
    icon: "SC",
    runtimePlanned: true,
  },
  {
    id: "groovy",
    name: "Groovy",
    extension: ".groovy",
    monaco: "plaintext",
    icon: "GR",
    runtimePlanned: true,
  },
  {
    id: "clojure",
    name: "Clojure",
    extension: ".clj",
    monaco: "clojure",
    icon: "CLJ",
    runtimePlanned: true,
  },
  {
    id: "fsharp",
    name: "F#",
    extension: ".fs",
    monaco: "plaintext",
    icon: "F#",
    runtimePlanned: true,
  },
  {
    id: "vbnet",
    name: "Visual Basic .NET",
    extension: ".vb",
    monaco: "vb",
    icon: "VB",
    runtimePlanned: true,
  },
  {
    id: "elixir",
    name: "Elixir",
    extension: ".ex",
    monaco: "plaintext",
    icon: "EX",
    runtimePlanned: true,
  },
  {
    id: "erlang",
    name: "Erlang",
    extension: ".erl",
    monaco: "plaintext",
    icon: "ER",
    runtimePlanned: true,
  },
  {
    id: "haskell",
    name: "Haskell",
    extension: ".hs",
    monaco: "haskell",
    icon: "HS",
    runtimePlanned: true,
  },
  {
    id: "ocaml",
    name: "OCaml",
    extension: ".ml",
    monaco: "plaintext",
    icon: "ML",
    runtimePlanned: true,
  },
  {
    id: "scheme",
    name: "Scheme",
    extension: ".scm",
    monaco: "scheme",
    icon: "SCM",
    runtimePlanned: true,
  },
  {
    id: "racket",
    name: "Racket",
    extension: ".rkt",
    monaco: "scheme",
    icon: "RK",
    runtimePlanned: true,
  },
  {
    id: "common-lisp",
    name: "Common Lisp",
    extension: ".lisp",
    monaco: "lisp",
    icon: "LISP",
    runtimePlanned: true,
  },
  {
    id: "prolog",
    name: "Prolog",
    extension: ".pl",
    monaco: "plaintext",
    icon: "PRO",
    runtimePlanned: true,
  },
  {
    id: "ada",
    name: "Ada",
    extension: ".adb",
    monaco: "plaintext",
    icon: "ADA",
    runtimePlanned: true,
  },
  {
    id: "cobol",
    name: "COBOL",
    extension: ".cob",
    monaco: "plaintext",
    icon: "COB",
    runtimePlanned: true,
  },
  {
    id: "assembly",
    name: "x86-64 Assembly",
    extension: ".asm",
    monaco: "asm",
    icon: "ASM",
    runtimePlanned: true,
  },
  {
    id: "wat",
    name: "WebAssembly Text",
    extension: ".wat",
    monaco: "plaintext",
    icon: "WAT",
    runtimePlanned: true,
  },
  {
    id: "zig",
    name: "Zig",
    extension: ".zig",
    monaco: "plaintext",
    icon: "ZIG",
    runtimePlanned: true,
  },
  {
    id: "nim",
    name: "Nim",
    extension: ".nim",
    monaco: "plaintext",
    icon: "NIM",
    runtimePlanned: true,
  },
  {
    id: "crystal",
    name: "Crystal",
    extension: ".cr",
    monaco: "ruby",
    icon: "CR",
    runtimePlanned: true,
  },
  {
    id: "dlang",
    name: "D",
    extension: ".d",
    monaco: "d",
    icon: "D",
    runtimePlanned: true,
  },
  {
    id: "pascal",
    name: "Pascal",
    extension: ".pas",
    monaco: "pascal",
    icon: "PAS",
    runtimePlanned: true,
  },
  {
    id: "solidity",
    name: "Solidity",
    extension: ".sol",
    monaco: "sol",
    icon: "SOL",
    runtimePlanned: true,
  },
  {
    id: "postgresql",
    name: "PostgreSQL SQL",
    extension: ".sql",
    monaco: "sql",
    icon: "PG",
    runtimePlanned: true,
  },
  {
    id: "mysql",
    name: "MySQL SQL",
    extension: ".sql",
    monaco: "sql",
    icon: "MY",
    runtimePlanned: true,
  },
  {
    id: "tsql",
    name: "T-SQL",
    extension: ".sql",
    monaco: "sql",
    icon: "TSQL",
    runtimePlanned: true,
  },
  {
    id: "plsql",
    name: "PL/SQL",
    extension: ".sql",
    monaco: "sql",
    icon: "PLSQL",
    runtimePlanned: true,
  },
  {
    id: "jsx",
    name: "JSX",
    extension: ".jsx",
    monaco: "javascript",
    icon: "JSX",
    runtimePlanned: true,
  },
  {
    id: "tsx",
    name: "TSX",
    extension: ".tsx",
    monaco: "typescript",
    icon: "TSX",
    runtimePlanned: true,
  },
  {
    id: "coffeescript",
    name: "CoffeeScript",
    extension: ".coffee",
    monaco: "coffeescript",
    icon: "COF",
    runtimePlanned: true,
  },
  {
    id: "gdscript",
    name: "GDScript",
    extension: ".gd",
    monaco: "plaintext",
    icon: "GDS",
    runtimePlanned: true,
  },
  {
    id: "cuda",
    name: "CUDA C++",
    extension: ".cu",
    monaco: "cpp",
    icon: "CU",
    runtimePlanned: true,
  },
  {
    id: "opencl",
    name: "OpenCL C",
    extension: ".cl",
    monaco: "c",
    icon: "OCL",
    runtimePlanned: true,
  },
  {
    id: "fsharp-script",
    name: "F# Script",
    extension: ".fsx",
    monaco: "plaintext",
    icon: "FSX",
    runtimePlanned: true,
  },
  {
    id: "powershell-data",
    name: "PowerShell Data",
    extension: ".psd1",
    monaco: "powershell",
    icon: "PSD",
    runtimePlanned: true,
  },
];


const DEFAULT_FILES = [
  {
    id: "main.py",
    name: "main.py",
    type: "file",
    language: "python",
    content:
`# Welcome to Barkalmo Code Studio

name = "Barkalmo"

print(f"Hello from {name}!")
`,
  },
  {
    id: "README.md",
    name: "README.md",
    type: "file",
    language: "markdown",
    content:
`# Barkalmo Code Studio

Welcome to your offline development environment.

## Features

- Multi-language editing
- Offline development
- Project management
- Integrated terminal
- Native desktop execution
`,
  },
  {
    id: "src",
    name: "src",
    type: "folder",
    children: [
      {
        id: "app.js",
        name: "app.js",
        type: "file",
        language: "javascript",
        content:
`function greet(name) {
  return \`Hello, \${name}!\`;
}

console.log(greet("Barkalmo"));
`,
      },
    ],
  },
];


function App() {

  const [files, setFiles] = useState(() => { try { const saved = JSON.parse(window.localStorage.getItem("barkalmo-local-project") || "null"); return Array.isArray(saved?.files) && saved.files.length ? saved.files : DEFAULT_FILES; } catch { return DEFAULT_FILES; } });

  // ---- sidebar views, folders, search and source control ----------
  const [projectName, setProjectName] =
    useState(() => { try { return JSON.parse(window.localStorage.getItem("barkalmo-local-project") || "null")?.projectName || "BARKALMO PROJECT"; } catch { return "BARKALMO PROJECT"; } });

  const [sidebarView, setSidebarView] =
    useState("explorer");

  const [caseSensitive, setCaseSensitive] =
    useState(false);

  const [baseline, setBaseline] = useState(() =>
    Object.fromEntries(
      flattenFiles(DEFAULT_FILES).map(f => [f.id, f.content])
    )
  );

  const [commits, setCommits] = useState([
    {
      id: "0000001",
      message: "Initial commit",
      time: new Date().toLocaleString(),
      count: flattenFiles(DEFAULT_FILES).length,
    },
  ]);

  const [commitMessage, setCommitMessage] =
    useState("");

  // Language pack downloads
  const [installing, setInstalling] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);

  const rootHandleRef = useRef(null);
  const folderInputRef = useRef(null);
  const editorRef = useRef(null);

  const [openTabs, setOpenTabs] = useState([
    "main.py",
  ]);

  const [activeFile, setActiveFile] =
    useState("main.py");

  const [code, setCode] =
    useState(DEFAULT_FILES[0].content);

  const [terminalOpen, setTerminalOpen] =
    useState(true);

  const [executionOutput, setExecutionOutput] = useState(["Run a program to see its output here."]);
  const [previewHtml, setPreviewHtml] = useState("");

  const [terminalOutput, setTerminalOutput] =
    useState([
      "Barkalmo Code Studio Terminal",
      "--------------------------------",
      "Offline development environment ready.",
      "",
      "Type a command or press Run.",
    ]);

  const [search, setSearch] =
    useState("");

  const [languageOpen, setLanguageOpen] =
    useState(false);

  const [selectedLanguage, setSelectedLanguage] =
    useState(LANGUAGES[0]);

  const [running, setRunning] =
    useState(false);
  const executionCancelledRef = useRef(false);
  const executionAbortRef = useRef(null);
  const executionModeRef = useRef("browser");
  const cloudJobRef = useRef(null);
    const [runtimes, setRuntimes] =
  useState([]);

const [backendReady, setBackendReady] =
  useState(false);
  useEffect(() => {
  async function connectBackend() {
    if (!isNativeApp()) {
      setRuntimes([]);
      setBackendReady(false);
      addTerminal("Browser mode: using isolated browser runtimes. Native language packs are available in the Barkalmo desktop app.");
      return;
    }
    try {
      addTerminal("Connecting to Barkalmo native backend...");

      const ping = await pingBarkalmo();

      addTerminal(`✓ ${ping}`);

      const result = await getRuntimes();

      setRuntimes(result);
      setBackendReady(true);

      addTerminal("✓ Native Rust backend connected.");

      const installed = result.filter(
        (runtime) => runtime.installed
      );

      addTerminal(
        `✓ ${installed.length}/${result.length} runtimes detected.`
      );

      installed.forEach((runtime) => {
        addTerminal(
          `  ✓ ${runtime.name}: ${
            runtime.version || "installed"
          }`
        );
      });
    } catch (error) {
      console.error(
        "Barkalmo backend connection error:",
        error
      );

      addTerminal(
        "✗ Native backend connection failed."
      );

      addTerminal(
        `✗ Error: ${String(error)}`
      );

      setBackendReady(false);
    }
  }

  connectBackend();
}, []);

  const [saved, setSaved] =
    useState(true);

  const [bottomTab, setBottomTab] =
    useState("TERMINAL");

  // Cloud workspace session and project sync.
  const [cloudOpen, setCloudOpen] = useState(false);

  const [cloudUser, setCloudUser] = useState(null);
  const [cloudToken, setCloudToken] = useState("");
  const [cloudProjects, setCloudProjects] = useState([]);
  const [cloudProjectId, setCloudProjectId] = useState(null);
  const [cloudRevision, setCloudRevision] = useState(0);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiConsent, setAiConsent] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessages, setAiMessages] = useState([]);
  const [aiError, setAiError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const uploadInputRef = useRef(null);
  const [analysisData, setAnalysisData] = useState(null);
  const [analysisSheet, setAnalysisSheet] = useState("");
  const [analysisFilter, setAnalysisFilter] = useState("");
  const [projectLinksByProject, setProjectLinksByProject] = useState(() => { try { return JSON.parse(window.localStorage.getItem("barkalmo-project-links") || "{}"); } catch { return {}; } });
  const projectLinks = projectLinksByProject[projectName] || [];
  function setProjectLinks(updater) { setProjectLinksByProject(previous => ({...previous, [projectName]: typeof updater === "function" ? updater(previous[projectName] || []) : updater})); }
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [studioSettings, setStudioSettings] = useState(() => { const defaults = { theme:"vs-dark", fontSize:14, fontFamily:"Cascadia Code, Consolas, monospace", minimap:true, wordWrap:"off", tabSize:4, autosave:true }; try { return {...defaults,...JSON.parse(window.localStorage.getItem("barkalmo-studio-settings") || "{}")}; } catch { return defaults; } });
  useEffect(() => { if (!studioSettings.autosave) return; try { window.localStorage.setItem("barkalmo-local-project", JSON.stringify({projectName,files})); } catch (error) { console.warn("Local project storage is full or unavailable.", error); } }, [projectName,files,studioSettings.autosave]);
  useEffect(() => { try { window.localStorage.setItem("barkalmo-studio-settings", JSON.stringify(studioSettings)); } catch (error) { console.warn("Could not save Studio settings.", error); } }, [studioSettings]);
  useEffect(() => { try { window.localStorage.setItem("barkalmo-project-links", JSON.stringify(projectLinksByProject)); } catch (error) { console.warn("Could not save project URLs.", error); } }, [projectLinksByProject]);


  useEffect(() => {
    const auth = window.barkalmoAuth;
    if (!auth?.isConfigured) {
      setCloudError("Central Barkalmo account authentication is not configured.");
      return undefined;
    }
    let cancelled = false;
    const syncAccount = async (session) => {
      try {
        const accessToken = session?.access_token || await auth.getAccessToken();
        const { data, error } = session?.user ? {data:{user:session.user},error:null} : await auth.getUser();
        if (error) throw error;
        if (cancelled) return;
        setCloudUser(data?.user || null);
        setCloudToken(accessToken || "");
        if (data?.user && accessToken) {
          const projects = await cloudApi.listProjects(accessToken);
          if (!cancelled) setCloudProjects(projects.projects || []);
        } else {
          setCloudProjects([]);
        }
      } catch (error) {
        if (!cancelled) {
          setCloudUser(null);
          setCloudToken("");
          setCloudProjects([]);
          setCloudError(error.message || "Could not load your central account session.");
        }
      }
    };
    syncAccount();
    const listener = auth.onAuthStateChange((_event, session) => { syncAccount(session); });
    return () => {
      cancelled = true;
      listener?.data?.subscription?.unsubscribe?.();
    };
  }, []);

  async function handleCloudAuth(event) {
    event?.preventDefault?.();
    window.location.assign("/account.html?mode=signin&returnTo=%2Fcode-studio%2F");
  }

  function signOutCloud() {
    setCloudOpen(false);
    setCloudError("Your central Barkalmo account remains signed in. Use Account Security to sign out everywhere.");
  }

  async function sendStudioAi(event) {
    event?.preventDefault?.();
    const message = aiPrompt.trim();
    if (!message || !aiConsent || aiBusy) return;
    const token = await window.barkalmoAuth?.getAccessToken?.();
    if (!token) {
      window.location.assign("/account.html?mode=signin&returnTo=%2Fcode-studio%2F");
      return;
    }
    setAiBusy(true);
    setAiError("");
    setAiMessages(previous => [...previous, {role:"user",content:message}]);
    setAiPrompt("");
    try {
      const response = await fetch("https://barkalmo-ecosystem-api.onrender.com/api/ai/chat", {
        method:"POST",
        headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},
        body:JSON.stringify({message,history:aiMessages.slice(-12),product:"code-studio",consent:true}),
        cache:"no-store"
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message || "Barkalmo AI is temporarily unavailable.");
      const answer = payload?.data?.text;
      if (typeof answer !== "string" || !answer.trim()) throw new Error("The AI service returned an empty response.");
      setAiMessages(previous => [...previous, {role:"assistant",content:answer}]);
    } catch (error) {
      setAiError(error.message || "Could not reach Barkalmo AI.");
    } finally {
      setAiBusy(false);
      setAiConsent(false);
    }
  }

  async function refreshCloudProjects() {
    if (!cloudToken) return;
    const data = await cloudApi.listProjects(cloudToken);
    setCloudProjects(data.projects || []);
  }

  async function saveCloudProject() {
    if (!cloudToken || !cloudUser) {
      setCloudError("Sign in before saving to the cloud.");
      return;
    }
    setCloudBusy(true);
    setCloudError("");
    try {
      const id = cloudProjectId || window.crypto.randomUUID();
      const cloudFiles = flattenFiles(files).map(file => ({
        path: file.id,
        content: file.content || ""
      }));
      const result = await cloudApi.saveProject(cloudToken, id, {
        name: projectName,
        files: cloudFiles,
        revision: cloudRevision
      });
      setCloudProjectId(result.project.id);
      setCloudRevision(Number(result.project.revision));
      await refreshCloudProjects();
      addTerminal(`✓ Saved "${projectName}" to Barkalmo Cloud (revision ${result.project.revision}).`);
      setCloudError("Cloud save complete.");
    } catch (error) {
      setCloudError(error.message || "Cloud save failed.");
    } finally {
      setCloudBusy(false);
    }
  }

  async function loadCloudProject(id) {
    if (!cloudToken) return;
    setCloudBusy(true);
    setCloudError("");
    try {
      const result = await cloudApi.getProject(cloudToken, id);
      const project = result.project;
      const entries = (project.files || []).map(file => ({
        path: file.path,
        content: file.content || ""
      }));
      applyProject(project.name, entries, null);
      setCloudProjectId(project.id);
      setCloudRevision(Number(project.revision));
      setCloudError(`Loaded "${project.name}".`);
      addTerminal(`✓ Loaded "${project.name}" from Barkalmo Cloud.`);
    } catch (error) {
      setCloudError(error.message || "Could not load that cloud project.");
    } finally {
      setCloudBusy(false);
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function downloadActiveFile() {
    const file = findFile(files, activeFile); if (!file) return;
    const blob = file.binaryBase64 ? new Blob([Uint8Array.from(atob(file.binaryBase64), ch => ch.charCodeAt(0))], {type:file.mimeType || 'application/octet-stream'}) : new Blob([code], {type:'text/plain;charset=utf-8'});
    downloadBlob(blob, file.name); addTerminal('Downloaded ' + file.name);
  }
  function downloadProjectMarkdown() {
    const sections = flattenFiles(files).map(file => { const ext = file.name.split('.').pop().toLowerCase(); const body = file.content || (file.binaryBase64 ? '[Binary workbook is preserved in the project; use Download to export it.]' : ''); return '## ' + file.id + '\n\n```' + ext + '\n' + body + '\n```'; });
    const text = '# ' + projectName + '\n\nExported from Barkalmo Code Studio on ' + new Date().toISOString() + '.\n\n' + sections.join('\n\n---\n\n');
    downloadBlob(new Blob([text], {type:'text/markdown;charset=utf-8'}), (projectName.replace(/[^a-z0-9-_]+/gi, '-') || 'barkalmo-project') + '.md');
  }
  function printActiveFile() {
    const file = findFile(files, activeFile); if (!file) return; const win = window.open('', '_blank'); if (!win) { addTerminal('Allow pop-ups to print this file.'); return; }
    const safe = String(code).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    win.document.write('<!doctype html><html><head><title>' + file.name + '</title><style>body{font:12px/1.5 monospace;padding:28px;color:#111}pre{white-space:pre-wrap}</style></head><body><h2>' + file.name + '</h2><pre>' + safe + '</pre><script>window.onload=function(){window.print()}</script></body></html>'); win.document.close();
  }
  async function handleUploads(event) {
    const selected = Array.from(event.target.files || []);
    for (const file of selected) {
      try {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.xlsx')) {
          const bytes = new Uint8Array(await file.arrayBuffer()); const sheets = await parseXlsxWorkbook(bytes);
          const entry = {id:file.name,name:file.name,type:'file',language:'plaintext',content:'',binaryBase64:bytesToBase64(bytes),mimeType:file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
          setFiles(prev => [...prev.filter(item => item.id !== entry.id), entry]); setAnalysisData({name:file.name,kind:'excel',sheets}); setAnalysisSheet(sheets[0]?.name || ''); setSidebarView('analysis'); addTerminal('Imported workbook ' + file.name + ' (' + sheets.length + ' sheets).');
        } else {
          const allowed = /\.(csv|tsv|txt|md|json|ya?ml|xml|html?|css|js|jsx|ts|tsx|py|r|do|sql|jl|m|sh|ps1|java|c|cpp|go|rs|php|rb|kt|swift|dart)$/i.test(file.name);
          if (!allowed) {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const entry = {id:file.name,name:file.name,type:'file',language:'plaintext',content:'',binaryBase64:bytesToBase64(bytes),mimeType:file.type || 'application/octet-stream'};
            setFiles(prev => [...prev.filter(item => item.id !== entry.id), entry]);
            addTerminal('Uploaded binary file ' + file.name);
            continue;
          }
          const content = await file.text(); const entry = {id:file.name,name:file.name,type:'file',language:detectLanguage(file.name),content}; setFiles(prev => [...prev.filter(item => item.id !== entry.id), entry]);
          if (/\.(csv|tsv)$/i.test(file.name)) { const rows = parseDelimitedText(content, lower.endsWith('.tsv') ? '\t' : ','); setAnalysisData({name:file.name,kind:'delimited',sheets:[{name:'Data',rows}]}); setAnalysisSheet('Data'); setSidebarView('analysis'); }
          addTerminal('Uploaded ' + file.name);
        }
      } catch (error) { addTerminal('Could not import ' + file.name + ': ' + String(error)); }
    }
    event.target.value = '';
  }
  function addProjectLink(event) {
    event.preventDefault(); try { const parsed = new URL(linkUrl.trim()); if (!['http:','https:'].includes(parsed.protocol)) throw new Error('Only HTTP and HTTPS links are allowed.'); setProjectLinks(prev => [...prev, {id:crypto.randomUUID(),url:parsed.href,label:linkLabel.trim() || parsed.hostname}]); setLinkUrl(''); setLinkLabel(''); setLinksOpen(false); } catch (error) { addTerminal('Invalid URL: ' + error.message); }
  }
  const activeFileData = useMemo(
    () => findFile(files, activeFile),
    [files, activeFile]
  );


  useEffect(() => {

    if (activeFileData) {

      setCode(
        activeFileData.content
      );

      const language =
        LANGUAGES.find(
          item =>
            item.id ===
            activeFileData.language
        );

      if (language) {
        setSelectedLanguage(language);
      }

    }

  }, [activeFileData]);


  const flat = useMemo(
    () => flattenFiles(files),
    [files]
  );


  const searchResults = useMemo(() => {
    const q = search.trim();
    if (!q) {
      return [];
    }

    const needle = caseSensitive ? q : q.toLowerCase();
    const norm = text =>
      caseSensitive ? text : text.toLowerCase();

    const results = [];
    let total = 0;

    for (const file of flat) {
      const nameMatch = norm(file.id).includes(needle);
      const lines = [];

      if (total < 500) {
        file.content.split("\n").forEach((text, index) => {
          if (total + lines.length >= 500) {
            return;
          }
          const col = norm(text).indexOf(needle);
          if (col !== -1) {
            lines.push({ line: index + 1, col, text });
          }
        });
      }

      if (nameMatch || lines.length) {
        results.push({ file, nameMatch, lines });
        total += lines.length;
      }
    }

    return results;
  }, [flat, search, caseSensitive]);


  const changes = useMemo(
    () =>
      flat
        .filter(
          f => !(f.id in baseline) || baseline[f.id] !== f.content
        )
        .map(f => ({
          file: f,
          status: f.id in baseline ? "M" : "A",
        })),
    [flat, baseline]
  );


  // ---- language packs (download a toolchain on first use) ----------

  async function installLanguagePack(language) {
    if (installing) {
      return false;
    }

    setInstallPrompt(null);
    setBottomTab("TERMINAL");
    setInstalling({ language: language.id, stage: "Starting" });
    addTerminal(`⬇ Downloading ${language.name}...`);

    const timer = setInterval(async () => {
      try {
        const status = await getInstallStatus();
        setInstalling(previous =>
          previous ? { ...previous, ...status } : previous
        );
      } catch {
        // ignore a missed poll
      }
    }, 400);

    let ok = false;

    try {
      await nativeInstallLanguage(language.id);
      addTerminal(`✓ ${language.name} is ready. Press Run.`);
      ok = true;
    } catch (error) {
      addTerminal(`✗ Could not download ${language.name}:`);
      String(error)
        .split("\n")
        .forEach(line => line.trim() && addTerminal(`  ${line}`));
    } finally {
      clearInterval(timer);
      setInstalling(null);
      try {
        setRuntimes(await getRuntimes());
      } catch {
        // keep the old list
      }
    }

    return ok;
  }


  async function installAllMissing() {
    for (const language of LANGUAGES) {
      const info = runtimes.find(item => item.id === language.id);
      if (info && !info.installed && info.pack_available) {
        const ok = await installLanguagePack(language);
        if (!ok) {
          break;
        }
      }
    }
  }


  // ---- opening a real folder --------------------------------------

  function applyProject(name, entries, handle) {
    const tree = buildTree(entries);
    const list = flattenFiles(tree);

    rootHandleRef.current = handle || null;

    setFiles(tree);
    setProjectName(name.toUpperCase());
    setBaseline(
      Object.fromEntries(list.map(f => [f.id, f.content]))
    );
    setCommits([
      {
        id: Math.random().toString(16).slice(2, 9),
        message: `Opened folder ${name}`,
        time: new Date().toLocaleString(),
        count: list.length,
      },
    ]);
    setCommitMessage("");
    setSidebarView("explorer");

    const first = list[0];
    setOpenTabs(first ? [first.id] : []);
    setActiveFile(first ? first.id : "");
    setSaved(true);

    addTerminal(
      `✓ Opened folder "${name}" (${list.length} files).`
    );

    if (!handle) {
      addTerminal(
        "ℹ This folder is open read-only: edits stay inside Barkalmo and are not written back to disk."
      );
    }
  }


  async function openFolder() {
    if (window.showDirectoryPicker) {
      try {
        const handle = await window.showDirectoryPicker({
          mode: "readwrite",
        });
        addTerminal(`Reading ${handle.name}...`);
        const entries = await readDirectory(handle);
        applyProject(handle.name, entries, handle);
        return;
      } catch (error) {
        if (error && error.name === "AbortError") {
          return;
        }
        console.warn("Directory picker failed, using fallback:", error);
      }
    }

    if (folderInputRef.current) {
      folderInputRef.current.click();
    }
  }


  async function handleFolderInput(event) {
    const list = Array.from(event.target.files || []);
    event.target.value = "";

    if (!list.length) {
      return;
    }

    const name =
      list[0].webkitRelativePath.split("/")[0] || "folder";

    addTerminal(`Reading ${name}...`);

    const entries = [];

    for (const file of list) {
      const parts = file.webkitRelativePath.split("/").slice(1);
      if (!parts.length || shouldSkipPath(parts, file.size)) {
        continue;
      }
      if (entries.length >= MAX_FILES) {
        addTerminal(`⚠ Only the first ${MAX_FILES} files were loaded.`);
        break;
      }
      try {
        const content = await file.text();
        if (!content.includes("\u0000")) {
          entries.push({ path: parts.join("/"), content });
        }
      } catch (error) {
        console.warn("Could not read", file.name, error);
      }
    }

    applyProject(name, entries, null);
  }


  async function writeToDisk(path, content) {
    const root = rootHandleRef.current;
    if (!root) {
      return;
    }

    const parts = path.split("/");
    let dir = root;

    for (const part of parts.slice(0, -1)) {
      dir = await dir.getDirectoryHandle(part, { create: true });
    }

    const handle = await dir.getFileHandle(
      parts[parts.length - 1],
      { create: true }
    );
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  }


  // ---- search -------------------------------------------------------

  function goToMatch(file, line) {
    openFile(file);

    if (line) {
      setTimeout(() => {
        const editor = editorRef.current;
        if (editor) {
          editor.revealLineInCenter(line);
          editor.setPosition({ lineNumber: line, column: 1 });
          editor.focus();
        }
      }, 200);
    }
  }


  // ---- source control (local snapshots) -----------------------------

  function commitChanges() {
    const message = commitMessage.trim();

    if (!saved) {
      addTerminal("⚠ Save your open file first, then commit.");
      return;
    }
    if (!message) {
      addTerminal("⚠ Type a commit message first.");
      return;
    }
    if (!changes.length) {
      addTerminal("⚠ Nothing to commit.");
      return;
    }

    setCommits(previous => [
      {
        id: Math.random().toString(16).slice(2, 9),
        message,
        time: new Date().toLocaleString(),
        count: changes.length,
      },
      ...previous,
    ]);
    setBaseline(
      Object.fromEntries(flat.map(f => [f.id, f.content]))
    );
    setCommitMessage("");

    addTerminal(
      `✓ Committed ${changes.length} file(s): ${message}`
    );
  }


  function discardChange(change) {
    const id = change.file.id;

    if (change.status === "M") {
      setFiles(previous =>
        updateFile(previous, id, baseline[id])
      );
      setSaved(true);
    } else {
      setFiles(previous => removeFile(previous, id));
      if (openTabs.includes(id)) {
        closeTab(id);
      }
    }

    addTerminal(`↩ Discarded changes to ${id}`);
  }


  async function openFile(file) {
    if (file.type !== "file") return;
    setActiveFile(file.id);
    if (!openTabs.includes(file.id)) setOpenTabs([...openTabs, file.id]);
    if (file.binaryBase64 && file.name.toLowerCase().endsWith(".xlsx")) {
      try {
        const bytes = Uint8Array.from(atob(file.binaryBase64), ch => ch.charCodeAt(0));
        const sheets = await parseXlsxWorkbook(bytes);
        setAnalysisData({name:file.name,kind:"excel",sheets});
        setAnalysisSheet(sheets[0]?.name || "");
        setSidebarView("analysis");
      } catch (error) {
        addTerminal("Could not reopen workbook: " + String(error));
      }
    }
  }


  function closeTab(fileId) {

    const nextTabs =
      openTabs.filter(
        id => id !== fileId
      );

    setOpenTabs(nextTabs);

    if (activeFile === fileId) {

      setActiveFile(
        nextTabs[nextTabs.length - 1] ||
        ""
      );

    }
  }


  function handleCodeChange(value) {

    setCode(value || "");

    setSaved(false);
  }


  function saveFile() {
  if (!activeFile) {
    return;
  }

  const updatedFiles = updateFile(files, activeFile, code);
  setFiles(updatedFiles);
  try {
    window.localStorage.setItem("barkalmo-local-project", JSON.stringify({ projectName, files: updatedFiles }));
  } catch (error) {
    addTerminal("⚠ Could not persist this project in browser storage: " + String(error));
  }

  setSaved(true);

  addTerminal(
    `✓ Saved ${activeFile}`
  );

  if (rootHandleRef.current) {
    writeToDisk(activeFile, code).catch((error) => {
      addTerminal(
        `✗ Could not write ${activeFile} to disk: ${String(error)}`
      );
    });
  }
}


async function stopCode() {
  if (!running) return;
  executionCancelledRef.current = true;
  const mode = executionModeRef.current;
  const jobToken = cloudJobRef.current;
  // Keep an in-flight cloud submission alive until it returns its job ID;
  // otherwise aborting the POST could leave an unaddressable remote job.
  if (mode !== "cloud" || jobToken) executionAbortRef.current?.abort();
  setExecutionOutput(previous => [...previous, "Execution stop requested."]);
  if (mode === "cloud" && jobToken && cloudToken) {
    try {
      const result = await cloudApi.cancelRuntimeJob(cloudToken, jobToken);
      addTerminal(result?.cancelled ? "■ Remote cloud process terminated." : "■ Cloud job is no longer running.");
    } catch (error) {
      addTerminal("⚠ Remote cancellation could not be confirmed: " + (error?.message || String(error)));
    }
  } else if (mode === "cloud") {
    addTerminal("⚠ Cloud submission has not returned a job ID yet; cancellation will be retried when the job ID is available.");
  } else {
    addTerminal(mode === "browser"
      ? "■ Stop requested. The isolated browser execution was interrupted."
      : "■ Stop requested. The native desktop command cannot yet be terminated by the current desktop bridge.");
  }
}

async function runCode() {
  if (running) return;
  if (!activeFile) { addTerminal("⚠ No file is open."); return; }
  executionCancelledRef.current = false;
  const executionController = new AbortController();
  executionAbortRef.current = executionController;

  const runtime = runtimes.find(item => item.id === selectedLanguage.id);
  const useNative = backendReady && runtime?.installed && !["sql", "html", "css"].includes(selectedLanguage.id);
  executionModeRef.current = useNative ? "native" : "browser";

  // Render previews inside the IDE rather than relying on popup permissions.
  setPreviewHtml("");

  setRunning(true);
  setTerminalOpen(true);
  setBottomTab("OUTPUT");
  setExecutionOutput([`Running ${activeFile}…`, `Language: ${selectedLanguage.name}`]);
  addTerminal("");
  addTerminal(`▶ Running ${activeFile}...`);
  addTerminal(`Language: ${selectedLanguage.name}`);
  const browserLanguages = new Set(["javascript", "typescript", "python", "sql", "html", "css"]);
  addTerminal(`Execution target: ${useNative ? "Barkalmo desktop runtime" : browserLanguages.has(selectedLanguage.id) ? "Isolated browser runtime" : "Barkalmo cloud runtime (requires worker service)"}`);

  try {
    let result;
    const { runSandboxed } = await import("./lib/sandbox-engine.js");
    const browserLanguages = new Set(["javascript", "typescript", "python", "sql", "html", "css"]);
    const specializedTarget = /specialized-(license|hardware|service|engine|toolchain)/.test(runtime?.execution_target || "");
    const needsCloudRuntime = !useNative && !browserLanguages.has(selectedLanguage.id) && !specializedTarget;
    if (needsCloudRuntime) executionModeRef.current = "cloud";

    if (needsCloudRuntime) {
      if (!cloudToken) {
        throw new Error("This language needs a Barkalmo-managed cloud runtime. Sign in to use cloud execution; the editor remains available without an account.");
      }

      if (new TextEncoder().encode(code).byteLength > 128_000) {
        throw new Error("Cloud jobs currently support source files up to 128 KiB. Reduce the file size or use an installed desktop runtime.");
      }
      const projectFiles = ["c", "cpp"].includes(selectedLanguage.id)
        ? flattenFiles(files)
            .filter(file => file.id !== activeFile && typeof file.content === "string" && (selectedLanguage.id === "c" ? /\.(c|h)$/i.test(file.id) : /\.(cc|cpp|cxx|h|hh|hpp|hxx)$/i.test(file.id)))
            .map(file => ({ path: file.id, content: file.content }))
        : [];
      if (projectFiles.length > 100) {
        throw new Error("Cloud C/C++ builds support up to 100 additional project files.");
      }
      const projectBytes = projectFiles.reduce((total, file) => total + new TextEncoder().encode(file.content).byteLength, 0);
      if (projectBytes > 2 * 1024 * 1024) {
        throw new Error("Additional C/C++ project files exceed the 2 MiB cloud build limit.");
      }
      addTerminal(`Cloud runtime: submitting an isolated ${projectFiles.length ? "multi-file " : ""}job to Barkalmo Cloud…`);
      const submitted = await cloudApi.createRuntimeJob(cloudToken, {
        language: selectedLanguage.id,
        source: code,
        filename: activeFile,
        dependencies: [],
        stdin: "",
        files: projectFiles
      }, executionController.signal);
      if (!submitted?.jobToken) throw new Error("Barkalmo Cloud did not return a valid execution job token.");
      cloudJobRef.current = submitted.jobToken;
      if (executionCancelledRef.current) {
        await cloudApi.cancelRuntimeJob(cloudToken, submitted.jobToken).catch(() => {});
        return;
      }

      const deadline = Date.now() + 35_000;
      let cloudResult = null;
      while (Date.now() < deadline) {
        await new Promise(resolve => window.setTimeout(resolve, 1000));
        if (executionCancelledRef.current || executionController.signal.aborted) return;
        cloudResult = await cloudApi.getRuntimeJob(cloudToken, submitted.jobToken, executionController.signal);
        if (["completed", "failed", "cancelled", "timeout", "error"].includes(String(cloudResult?.status || "").toLowerCase())) break;
      }
      if (!cloudResult) {
        await cloudApi.cancelRuntimeJob(cloudToken, submitted.jobToken).catch(() => {});
        throw new Error("The cloud runtime did not return a job result; the remote job was asked to stop.");
      }
      if (!["completed", "failed", "cancelled", "timeout", "error"].includes(String(cloudResult.status || "").toLowerCase())) {
        await cloudApi.cancelRuntimeJob(cloudToken, submitted.jobToken).catch(() => {});
        throw new Error("Cloud execution exceeded the 35-second editor wait limit; the remote job was asked to stop.");
      }
      result = {
        success: cloudResult.status === "completed" && cloudResult.exit_code === 0,
        stdout: cloudResult.stdout || "",
        stderr: [cloudResult.compile_output, cloudResult.stderr].filter(Boolean).join("\n"),
        message: `Barkalmo Cloud worker finished with status: ${cloudResult.status}.`,
        engine: "barkalmo-cloud"
      };
    } else {
      result = await runSandboxed({
        language: selectedLanguage.id,
        code,
        nativeAvailable: backendReady,
        runtime,
        signal: executionController.signal
      });
    }

    if (executionCancelledRef.current || executionController.signal.aborted) return;
    const lines = [];
    if (result.stdout) lines.push("OUTPUT", ...String(result.stdout).replace(/\r/g, "").split("\n"));
    if (result.stderr) lines.push("ERROR", ...String(result.stderr).replace(/\r/g, "").split("\n"));
    if (!result.stdout && !result.stderr && !result.previewHtml) lines.push(result.success ? "Program completed with no output." : "Execution failed without diagnostic output.");
    if (result.message) lines.push(result.message);
    lines.push(result.success ? "✓ Program finished successfully." : "✗ Program did not complete successfully.");
    setExecutionOutput(lines);

    if (result.previewHtml) {
      setPreviewHtml(result.previewHtml);
      addTerminal("Preview rendered inside Barkalmo Code Studio.");
    }
    if (result.stdout) {
      addTerminal("OUTPUT");
      String(result.stdout).replace(/\r/g, "").split("\n").forEach(line => addTerminal(line));
    }
    if (result.stderr) {
      addTerminal("ERROR");
      String(result.stderr).replace(/\r/g, "").split("\n").forEach(line => addTerminal("⚠ " + line));
    }
    if (result.message) addTerminal(result.message);
    addTerminal(result.success ? "✓ Program finished successfully." : "✗ Program did not complete successfully.");
  } catch (error) {
    if (error?.name === "AbortError" || executionCancelledRef.current || executionController.signal.aborted) {
      setExecutionOutput(["Execution stopped by user."]);
      addTerminal("■ Execution stopped.");
    } else {
      const message = error?.message || String(error);
      setExecutionOutput(["Execution error", message]);
      addTerminal("✗ " + message);
    }
  } finally {
    if (executionAbortRef.current === executionController) executionAbortRef.current = null;
    cloudJobRef.current = null;
    executionModeRef.current = "browser";
    setRunning(false);
  }
}


  function addTerminal(message) {

    setTerminalOutput(
      previous => [
        ...previous,
        message,
      ]
    );
  }


  function createFile() {

    const name =
      window.prompt(
        "Enter the new file name:"
      );

    if (!name) {
      return;
    }

    const language =
      detectLanguage(name);

    const newFile = {
      id: name,
      name,
      type: "file",
      language,
      content: "",
    };

    setFiles(
      previous => [
        ...previous,
        newFile,
      ]
    );

    openFile(newFile);
  }


  function selectLanguage(language) {

    setSelectedLanguage(language);

    setLanguageOpen(false);

    if (activeFileData) {

      setFiles(
        previous =>
          updateLanguage(
            previous,
            activeFile,
            language.id
          )
      );

    }
  }


  return (

    <div className="barkalmo-app">

      {/* TOP BAR */}

      <header className="topbar">

        <div className="brand">

          <div className="brand-logo">
            <Code2 size={20} />
          </div>

          <div>

            <div className="brand-name">
              Barkalmo
            </div>

            <div className="brand-product">
              Code Studio
            </div>

          </div>

        </div>


        <div className="top-actions">

          <input
            ref={folderInputRef}
            type="file"
            webkitdirectory=""
            directory=""
            multiple
            style={{ display: "none" }}
            onChange={handleFolderInput}
          />

          <button className="top-button" title="Open Barkalmo AI assistant" onClick={() => setAiOpen(true)}>
            <Code2 size={16} /><span>AI Assistant</span>
          </button>

          <button
            className="top-button"
            title="Open cloud workspace"
            onClick={() => { setCloudError(""); setCloudOpen(true); }}
          >
            <Cloud size={16} />
            <span>{cloudUser ? "Cloud" : "Sign in"}</span>
          </button>

          <input ref={uploadInputRef} type="file" multiple style={{display:"none"}} onChange={handleUploads} />
          <button className="top-button" title="Upload files into project" onClick={() => uploadInputRef.current?.click()}><Upload size={15}/><span>Upload</span></button>
          <button className="top-button" title="Download current file" onClick={downloadActiveFile}><Download size={15}/><span>Download</span></button>
          <button className="top-button" title="Export project as Markdown" onClick={downloadProjectMarkdown}><FileSpreadsheet size={15}/><span>Project .md</span></button>
          <button className="top-button" title="Print current file" onClick={printActiveFile}><Printer size={15}/><span>Print</span></button>
          <button className="top-button" title="Manage project URLs" onClick={() => setLinksOpen(true)}><Link2 size={15}/><span>URLs</span></button>
          <button
            className="top-button"
            title="Open folder"
            onClick={openFolder}
          >
            <FolderOpen size={16} />
            <span>Open Folder</span>
          </button>


          <button
            className="top-button"
            onClick={createFile}
            title="New file"
          >
            <FilePlus size={16} />
            <span>New File</span>
          </button>


          <button
            className="top-button"
            onClick={saveFile}
            title="Save"
          >
            <Save size={16} />
            <span>Save</span>
          </button>


          <button
            className={
              running
                ? "run-button running"
                : "run-button"
            }
            onClick={
              running
                ? stopCode
                : runCode
            }
          >

            {running ? (
              <>
                <Square size={14} />
                Stop
              </>
            ) : (
              <>
                <Play size={14} />
                Run
              </>
            )}

          </button>

        </div>


        <div className="top-right">

          <div className="offline-indicator">

            <WifiOff size={13} />

            Offline Ready

          </div>


          <button type="button" className="icon-button" title="Studio settings" aria-label="Open Studio Settings" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}><Settings size={17} /></button>

        </div>

      </header>


      {settingsOpen && (
        <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="modal studio-settings-modal" role="dialog" aria-modal="true" aria-labelledby="studio-settings-title" onClick={event => event.stopPropagation()}>
            <div className="cloud-modal-heading"><div><h3 id="studio-settings-title">Studio Settings</h3><p>Customize the editor. Preferences are saved on this device.</p></div><button type="button" className="cloud-close" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={16} /></button></div>
            <div className="settings-grid">
              <label>Color theme<select value={studioSettings.theme} onChange={event => setStudioSettings(s => ({...s,theme:event.target.value}))}><option value="vs-dark">Dark</option><option value="vs">Light</option><option value="hc-black">High contrast</option></select></label>
              <label>Editor font size<input type="number" min="10" max="32" value={studioSettings.fontSize} onChange={event => setStudioSettings(s => ({...s,fontSize:event.target.value}))} /></label>
              <label>Tab size<select value={studioSettings.tabSize} onChange={event => setStudioSettings(s => ({...s,tabSize:event.target.value}))}><option value="2">2 spaces</option><option value="4">4 spaces</option><option value="8">8 spaces</option></select></label>
              <label>Word wrap<select value={studioSettings.wordWrap} onChange={event => setStudioSettings(s => ({...s,wordWrap:event.target.value}))}><option value="off">Off</option><option value="on">On</option><option value="wordWrapColumn">Column</option></select></label>
              <label>Font family<input value={studioSettings.fontFamily} onChange={event => setStudioSettings(s => ({...s,fontFamily:event.target.value}))} /></label>
              <label className="settings-check"><input type="checkbox" checked={studioSettings.minimap} onChange={event => setStudioSettings(s => ({...s,minimap:event.target.checked}))} /> Show minimap</label>
              <label className="settings-check"><input type="checkbox" checked={studioSettings.autosave} onChange={event => setStudioSettings(s => ({...s,autosave:event.target.checked}))} /> Save local project automatically</label>
            </div>
            <div className="cloud-project-actions"><button className="modal-secondary" onClick={() => setStudioSettings({theme:"vs-dark",fontSize:14,fontFamily:"Cascadia Code, Consolas, monospace",minimap:true,wordWrap:"off",tabSize:4,autosave:true})}>Reset defaults</button><button className="modal-primary" onClick={() => setSettingsOpen(false)}>Done</button></div>
          </section>
        </div>
      )}

      {aiOpen && (
        <div className="modal-backdrop" onClick={() => setAiOpen(false)}>
          <section className="modal cloud-modal" role="dialog" aria-modal="true" aria-labelledby="studio-ai-title" onClick={event => event.stopPropagation()}>
            <div className="cloud-modal-heading">
              <div><h3 id="studio-ai-title">Barkalmo AI · Code assistant</h3><p>Independent AI Engine, securely connected through your Ecosystem account.</p></div>
              <button className="cloud-close" onClick={() => setAiOpen(false)} aria-label="Close AI assistant"><X size={16} /></button>
            </div>
            <div className="cloud-project-list" style={{maxHeight:360,overflowY:"auto"}}>
              {aiMessages.length===0 ? <p>Ask for code explanations, debugging help, refactoring ideas or learning guidance. Your active file is not sent automatically.</p> : aiMessages.map((item,index) => <div className="cloud-project-row" key={index}><div><strong>{item.role==="user"?"You":"Barkalmo AI"}</strong><span style={{whiteSpace:"pre-wrap"}}>{item.content}</span></div></div>)}
            </div>
            <form onSubmit={sendStudioAi}>
              <textarea className="cloud-input" rows={4} maxLength={8000} value={aiPrompt} onChange={event=>setAiPrompt(event.target.value)} placeholder="Describe the code problem or ask a question…" required />
              <label className="cloud-security-note" style={{display:"flex",gap:8,alignItems:"flex-start"}}><input type="checkbox" checked={aiConsent} onChange={event=>setAiConsent(event.target.checked)} required /><span>I agree to send this message and the displayed recent conversation to the independent Barkalmo AI service. I will not include secrets or private records.</span></label>
              {aiError && <div className="cloud-message" role="status">{aiError}</div>}
              <div className="cloud-project-actions"><button className="modal-primary" type="submit" disabled={aiBusy||!aiConsent||!aiPrompt.trim()}>{aiBusy?"Thinking…":"Send to Barkalmo AI"}</button><button className="modal-secondary" type="button" onClick={()=>setAiMessages([])}>Clear chat</button></div>
            </form>
          </section>
        </div>
      )}

      {cloudOpen && (
        <div className="modal-backdrop" onClick={() => setCloudOpen(false)}>
          <div className="modal cloud-modal" onClick={event => event.stopPropagation()}>
            <div className="cloud-modal-heading">
              <div><h3>Code Studio projects</h3><p>Projects are saved under your central Barkalmo account.</p></div>
              <button className="cloud-close" onClick={() => setCloudOpen(false)} aria-label="Close projects panel"><X size={16} /></button>
            </div>
            {cloudUser ? (
              <>
                <div className="cloud-account"><strong>{cloudUser.email}</strong><span>Central account connected</span></div>
                <div className="cloud-project-actions">
                  <button className="modal-primary" onClick={saveCloudProject} disabled={cloudBusy}>{cloudBusy ? "Working..." : "Save current project"}</button>
                  <button className="modal-secondary" onClick={refreshCloudProjects} disabled={cloudBusy}>Refresh list</button>
                </div>
                <div className="cloud-project-list"><strong>Saved projects</strong>
                  {cloudProjects.length === 0 ? <p>No cloud projects yet. Save this project to get started.</p> : cloudProjects.map(project => (
                    <div className="cloud-project-row" key={project.id}>
                      <div><strong>{project.name}</strong><span>Revision {project.revision} · {new Date(project.updated_at).toLocaleString()}</span></div>
                      <button className="modal-secondary" onClick={() => loadCloudProject(project.id)} disabled={cloudBusy}>Open</button>
                    </div>
                  ))}
                </div>
                <div className="modal-actions"><button className="modal-secondary" onClick={() => setCloudOpen(false)}>Close</button></div>
              </>
            ) : (
              <div className="cloud-account">
                <strong>Sign in to your Barkalmo account</strong>
                <span>Code Studio uses the same account as the rest of the Ecosystem. It does not create a separate account.</span>
                <div className="cloud-project-actions"><button className="modal-primary" onClick={handleCloudAuth}>Continue to Barkalmo sign in</button></div>
              </div>
            )}
            {cloudError && <div className="cloud-message" role="status">{cloudError}</div>}
          </div>
        </div>
      )}

      {installPrompt && (
        <div
          className="modal-backdrop"
          onClick={() => setInstallPrompt(null)}
        >
          <div
            className="modal"
            onClick={event => event.stopPropagation()}
          >
            <h3>{installPrompt.language.name} isn't installed</h3>
            <p>
              Barkalmo can download it now
              {installPrompt.sizeMb
                ? ` (about ${installPrompt.sizeMb} MB)`
                : ""}
              {" "}and keep it in its own folder. This only happens once,
              and it does not change anything else on your computer.
            </p>
            <div className="modal-actions">
              <button
                className="modal-secondary"
                onClick={() => setInstallPrompt(null)}
              >
                Not now
              </button>
              <button
                className="modal-primary"
                onClick={() =>
                  installLanguagePack(installPrompt.language)
                }
              >
                Download {installPrompt.language.name}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE */}

      <div className="workspace">


        {/* ACTIVITY BAR */}

        <aside className="activity-bar">

          <ActivityIcon
            icon={<Files size={20} />}
            title="Explorer"
            active={sidebarView === "explorer"}
            onClick={() => setSidebarView("explorer")}
          />

          <ActivityIcon
            icon={<Search size={20} />}
            title="Search"
            active={sidebarView === "search"}
            onClick={() => setSidebarView("search")}
          />

          <ActivityIcon icon={<BarChart3 size={20}/>} title="Data Analysis Workbench" active={sidebarView === "analysis"} onClick={() => setSidebarView("analysis")} />
          <ActivityIcon icon={<Link2 size={20}/>} title="Project URLs" active={sidebarView === "links"} onClick={() => setSidebarView("links")} />
          <ActivityIcon
            icon={<GitBranch size={20} />}
            title="Source Control"
            active={sidebarView === "git"}
            badge={changes.length}
            onClick={() => setSidebarView("git")}
          />

          <div className="activity-spacer" />

          <ActivityIcon
            icon={<Settings size={20} />}
            title="Language Packs"
            active={sidebarView === "packs"}
            onClick={() => setSidebarView("packs")}
          />

        </aside>


        {/* EXPLORER */}

        <aside className="explorer">

          {sidebarView === "explorer" && (
            <>
              <div className="explorer-title">

                <span>
                  EXPLORER
                </span>

                <button
                  className="mini-icon"
                  onClick={createFile}
                >
                  <Plus size={15} />
                </button>

              </div>


              <div className="project-header">

                <ChevronDown size={14} />

                <span>
                  {projectName}
                </span>

                <MoreHorizontal size={15} />

              </div>


              <div className="file-tree">

                <FileTree
                  files={files}
                  onOpen={openFile}
                  level={0}
                />

              </div>
            </>
          )}

          {sidebarView === "search" && (
            <SearchPanel
              query={search}
              setQuery={setSearch}
              caseSensitive={caseSensitive}
              setCaseSensitive={setCaseSensitive}
              results={searchResults}
              onOpen={goToMatch}
            />
          )}

          {sidebarView === "packs" && (
            <PacksPanel
              languages={LANGUAGES}
              runtimes={runtimes}
              installing={installing}
              onInstall={installLanguagePack}
              onInstallAll={installAllMissing}
            />
          )}

          {sidebarView === "links" && (
            <>
              <div className="explorer-title"><span>PROJECT URLS</span><button className="mini-icon" onClick={() => setLinksOpen(true)}><Plus size={15}/></button></div>
              <div className="project-links-list">
                {projectLinks.length === 0 ? <p className="panel-note">Add documentation, API references, dashboards, and related links.</p> : projectLinks.map(item => <div className="project-link-row" key={item.id}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.label}<ExternalLink size={12}/></a><button className="mini-icon" onClick={() => setProjectLinks(prev => prev.filter(link => link.id !== item.id))}><X size={13}/></button></div>)}
              </div>
            </>
          )}

          {sidebarView === "git" && (
            <GitPanel
              changes={changes}
              commits={commits}
              message={commitMessage}
              setMessage={setCommitMessage}
              onCommit={commitChanges}
              onDiscard={discardChange}
              onOpen={goToMatch}
            />
          )}

        </aside>


        {/* EDITOR */}

        <main className="editor-container">
        {sidebarView === "analysis" ? <DataAnalysisWorkbench data={analysisData} selectedSheet={analysisSheet} onSelectSheet={setAnalysisSheet} filter={analysisFilter} onFilter={setAnalysisFilter} onImport={() => uploadInputRef.current?.click()} onExport={(rows,name) => downloadBlob(new Blob([rowsToCsv(rows)], {type:"text/csv;charset=utf-8"}), name)} onExportReport={(html,name) => downloadBlob(new Blob([html], {type:"text/html;charset=utf-8"}), name)} /> : <>


          {/* TABS */}

          <div className="tabs">

            {openTabs.map(
              fileId => {

                const file =
                  findFile(
                    files,
                    fileId
                  );

                if (!file) {
                  return null;
                }

                return (

                  <div
                    key={fileId}
                    className={
                      activeFile === fileId
                        ? "tab active"
                        : "tab"
                    }
                    onClick={() =>
                      setActiveFile(fileId)
                    }
                  >

                    <span className="tab-language">

                      {getLanguageIcon(
                        file.name
                      )}

                    </span>


                    <span className="tab-name">

                      {file.name}

                    </span>


                    {activeFile === fileId &&
                      !saved && (
                        <span className="unsaved-dot">
                          ●
                        </span>
                      )}


                    <button
                      className="tab-close"
                      onClick={event => {

                        event.stopPropagation();

                        closeTab(fileId);

                      }}
                    >

                      <X size={13} />

                    </button>

                  </div>

                );

              }
            )}


            <button
              className="new-tab"
              onClick={createFile}
            >
              <Plus size={15} />
            </button>

          </div>


          {/* BREADCRUMBS */}

          <div className="breadcrumbs">

            <span>
              barkalmo-project
            </span>

            <ChevronRight size={13} />

            <span className="breadcrumb-current">

              {activeFile || "No file"}

            </span>

          </div>


          {/* MONACO */}

          <div className="editor">

            {activeFile ? (

              <Editor

                height="100%"

                language={
                  selectedLanguage.monaco
                }

                value={code}

                onMount={editor => {
                  editorRef.current = editor;
                }}

                onChange={
                  handleCodeChange
                }

                theme={studioSettings.theme}

                options={{

                  fontSize: Number(studioSettings.fontSize),

                  fontFamily: studioSettings.fontFamily,

                  minimap: {
                    enabled: studioSettings.minimap,
                  },

                  automaticLayout: true,

                  smoothScrolling: true,

                  cursorBlinking:
                    "smooth",

                  bracketPairColorization: {
                    enabled: true,
                  },

                  padding: {
                    top: 12,
                  },

                  scrollBeyondLastLine:
                    false,

                  renderWhitespace:
                    "selection",

                  wordWrap: studioSettings.wordWrap,

                  tabSize: Number(studioSettings.tabSize),

                  insertSpaces: true,

                  folding: true,

                  suggestOnTriggerCharacters:
                    true,

                }}

              />

            ) : (

              <div className="empty-editor">

                <Code2 size={50} />

                <h2>
                  Barkalmo Code Studio
                </h2>

                <p>
                  Open a file to start coding.
                </p>

                <button
                  onClick={createFile}
                >
                  Create File
                </button>

              </div>

            )}

          </div>


          {/* BOTTOM PANEL */}

          {terminalOpen && (

            <section className="bottom-panel">

              <div className="panel-tabs">

                <button
                  className={
                    bottomTab === "TERMINAL"
                      ? "panel-tab active"
                      : "panel-tab"
                  }
                  onClick={() =>
                    setBottomTab(
                      "TERMINAL"
                    )
                  }
                >
                  <Terminal size={14} />
                  TERMINAL
                </button>


                <button
                  className={
                    bottomTab === "OUTPUT"
                      ? "panel-tab active"
                      : "panel-tab"
                  }
                  onClick={() =>
                    setBottomTab(
                      "OUTPUT"
                    )
                  }
                >
                  OUTPUT
                </button>


                <button
                  className={
                    bottomTab === "PROBLEMS"
                      ? "panel-tab active"
                      : "panel-tab"
                  }
                  onClick={() =>
                    setBottomTab(
                      "PROBLEMS"
                    )
                  }
                >
                  PROBLEMS
                </button>


                <div className="panel-spacer" />

                <button
                  className="panel-close"
                  onClick={() =>
                    setTerminalOpen(
                      false
                    )
                  }
                >
                  <X size={15} />
                </button>

              </div>


              <div className="terminal-content">

                {bottomTab === "TERMINAL" ? (

                  terminalOutput.map(
                    (line, index) => (

                      <div
                        key={index}
                        className="terminal-line"
                      >

                        {line}

                      </div>

                    )
                  )

                ) : bottomTab === "OUTPUT" ? (

                  <>
                    {executionOutput.map((line, index) => (
                      <div key={index} className="terminal-line">{line}</div>
                    ))}
                    {previewHtml && (
                      <iframe
                        title="Barkalmo HTML preview"
                        sandbox="allow-scripts"
                        srcDoc={previewHtml}
                        style={{ width: "100%", height: "420px", marginTop: "12px", border: "1px solid #26344A", borderRadius: "6px", background: "#fff" }}
                      />
                    )}
                  </>

                ) : (

                  <div className="empty-panel">
                    No problems detected.
                  </div>

                )}

              </div>

            </section>

          )}


          {/* STATUS BAR */}

          <footer className="statusbar">

            <div className="status-left">

              <span>
                <GitBranch size={12} />
                main
                {changes.length > 0 && ` ● ${changes.length}`}
              </span>

              <span>
                0 errors
              </span>

              <span>
                0 warnings
              </span>

            </div>


            <div className="status-right">

              <div className="language-selector">

                <button
                  onClick={() =>
                    setLanguageOpen(
                      !languageOpen
                    )
                  }
                >

                  <span className="language-icon">
                    {selectedLanguage.icon}
                  </span>

                  {selectedLanguage.name}

                  <ChevronDown size={13} />

                </button>


                {languageOpen && (

                  <div className="language-menu">

                    <div className="language-menu-title">

                      SELECT LANGUAGE

                    </div>


                    {LANGUAGES.map(
                      language => (

                        <button
                          key={language.id}
                          onClick={() =>
                            selectLanguage(
                              language
                            )
                          }
                        >

                          <span className="language-icon">

                            {language.icon}

                          </span>

                          {language.name}

                          <span className="extension">

                            {language.extension}

                          </span>

                        </button>

                      )
                    )}

                  </div>

                )}

              </div>


              <span>
                UTF-8
              </span>

              <span>
                LF
              </span>

              <span>
                {saved ? (
                  <>
                    <CheckCircle2 size={12} />
                    Saved
                  </>
                ) : (
                  "Modified"
                )}
              </span>

            </div>

          </footer>

        </>
        }
        </main>

      </div>

      {linksOpen && (
        <div className="modal-backdrop" onClick={() => setLinksOpen(false)}>
          <section className="modal" onClick={event => event.stopPropagation()}>
            <div className="cloud-modal-heading"><div><h3>Project URLs</h3><p>Save documentation, APIs, dashboards, and related resources.</p></div><button className="cloud-close" onClick={() => setLinksOpen(false)}><X size={16}/></button></div>
            <form onSubmit={addProjectLink}>
              <label className="cloud-label">URL</label><input className="cloud-input" type="url" required placeholder="https://docs.example.com" value={linkUrl} onChange={event => setLinkUrl(event.target.value)}/>
              <label className="cloud-label">Display name (optional)</label><input className="cloud-input" placeholder="API documentation" value={linkLabel} onChange={event => setLinkLabel(event.target.value)}/>
              <div className="modal-actions"><button type="button" className="modal-secondary" onClick={() => setLinksOpen(false)}>Cancel</button><button type="submit" className="modal-primary">Add URL</button></div>
            </form>
            {projectLinks.length > 0 && <div className="cloud-project-list"><strong>Saved links</strong>{projectLinks.map(item => <div className="project-link-row" key={item.id}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.label}<ExternalLink size={12}/></a><button className="mini-icon" onClick={() => setProjectLinks(prev => prev.filter(link => link.id !== item.id))}><X size={13}/></button></div>)}</div>}
          </section>
        </div>
      )}

    </div>
  );
}


/* =========================================================
   ACTIVITY ICON
========================================================= */

function ActivityIcon({
  icon,
  active = false,
  title,
  badge = 0,
  onClick,
}) {

  return (

    <button
      title={title}
      onClick={onClick}
      className={
        active
          ? "activity-icon active"
          : "activity-icon"
      }
    >

      {icon}

      {badge > 0 && (
        <span className="activity-badge">
          {badge > 99 ? "99+" : badge}
        </span>
      )}

    </button>

  );
}


/* =========================================================
   SEARCH PANEL
========================================================= */

function SearchPanel({
  query,
  setQuery,
  caseSensitive,
  setCaseSensitive,
  results,
  onOpen,
}) {

  const matchCount = results.reduce(
    (sum, r) => sum + r.lines.length,
    0
  );

  return (
    <>
      <div className="explorer-title">
        <span>SEARCH</span>
      </div>

      <div className="panel-body">

        <div className="search-box">
          <input
            autoFocus
            className="panel-input"
            placeholder="Search files and text"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <button
            className={
              caseSensitive
                ? "case-toggle on"
                : "case-toggle"
            }
            title="Match case"
            onClick={() => setCaseSensitive(!caseSensitive)}
          >
            Aa
          </button>
        </div>

        {query.trim() && (
          <div className="panel-note">
            {matchCount} match{matchCount === 1 ? "" : "es"} in{" "}
            {results.length} file{results.length === 1 ? "" : "s"}
          </div>
        )}

        <div className="panel-scroll">
          {results.map(({ file, nameMatch, lines }) => (
            <div key={file.id} className="result-group">

              <div
                className="result-file"
                onClick={() => onOpen(file, 0)}
                title={file.id}
              >
                <span className="file-language-icon">
                  {getLanguageIcon(file.name)}
                </span>
                <span className="result-name">{file.id}</span>
                {nameMatch && (
                  <span className="result-tag">name</span>
                )}
              </div>

              {lines.map(match => {
                const trimmed = match.text.trim();
                const lead = match.text.length - match.text.trimStart().length;
                const col = Math.max(0, match.col - lead);
                const start = Math.max(0, col - 24);
                const before = trimmed.slice(start, col);
                const hit = trimmed.slice(col, col + query.trim().length);
                const after = trimmed.slice(
                  col + query.trim().length,
                  col + query.trim().length + 80
                );

                return (
                  <div
                    key={match.line}
                    className="result-line"
                    onClick={() => onOpen(file, match.line)}
                  >
                    <span className="result-lineno">{match.line}</span>
                    <span className="result-text">
                      {start > 0 && "…"}
                      {before}
                      <mark>{hit}</mark>
                      {after}
                    </span>
                  </div>
                );
              })}

            </div>
          ))}

          {query.trim() && results.length === 0 && (
            <div className="panel-note">No results.</div>
          )}
        </div>

      </div>
    </>
  );
}


/* =========================================================
   LANGUAGE PACKS PANEL
========================================================= */

function PacksPanel({
  languages,
  runtimes,
  installing,
  onInstall,
  onInstallAll,
}) {

  const missingCount = runtimes.filter(
    r => !r.installed && r.pack_available
  ).length;

  return (
    <>
      <div className="explorer-title">
        <span>LANGUAGE PACKS</span>
      </div>

      <div className="panel-body">

        <div className="panel-note">
          Barkalmo downloads a language the first time you need it and
          keeps it in its own folder.
        </div>

        <button
          className="commit-button"
          disabled={!missingCount || !!installing}
          onClick={onInstallAll}
        >
          {missingCount
            ? `Download all missing (${missingCount})`
            : "Everything available is installed"}
        </button>

        <div className="panel-scroll">
          {languages.map(language => {
            const info = runtimes.find(r => r.id === language.id);
            const busy = installing && installing.language === language.id;

            const percent =
              busy && installing.total_mb
                ? Math.min(
                    100,
                    Math.round(
                      (installing.downloaded_mb / installing.total_mb) * 100
                    )
                  )
                : null;

            return (
              <div key={language.id} className="pack-row">

                <div className="pack-head">
                  <span className="file-language-icon">{language.icon}</span>
                  <span className="result-name">{language.name}</span>

                  {info && info.installed && (
                    <span className="pack-ok">Installed</span>
                  )}

                  {info && !info.installed && info.pack_available && (
                    <button
                      className="pack-button"
                      disabled={!!installing}
                      onClick={() => onInstall(language)}
                    >
                      {busy ? "Working…" : `Download ${info.pack_size_mb} MB`}
                    </button>
                  )}

                  {info && !info.installed && !info.pack_available && (
                    <span className="pack-manual">Install manually</span>
                  )}
                </div>

                {info && info.installed && info.version && (
                  <div className="pack-detail">{info.version}</div>
                )}
                {info && (
                  <div className="pack-detail">
                    {info.execution_supported
                      ? `Execution adapter: ${info.execution_target || "available"}`
                      : `Detected only; execution adapter is not ready. ${info.execution_target || ""}`}
                  </div>
                )}

                {info && !info.installed && !info.pack_available && (
                  <div className="pack-detail">{info.hint}</div>
                )}
                {!info && language.runtimePlanned && (
                  <span className="pack-manual">Runtime integration planned</span>
                )}
                {!info && language.runtimePlanned && (
                  <div className="pack-detail">Syntax editing is available; execution is not enabled until a verified engine and installer are integrated.</div>
                )}

                {busy && (
                  <div className="pack-progress">
                    <div className="pack-stage">
                      {installing.pack ? `${installing.pack}: ` : ""}
                      {installing.stage || "Working"}
                      {installing.steps > 1
                        ? ` (${installing.step}/${installing.steps})`
                        : ""}
                    </div>
                    <div className="pack-bar">
                      <div
                        className={
                          percent === null
                            ? "pack-bar-fill indeterminate"
                            : "pack-bar-fill"
                        }
                        style={
                          percent === null ? undefined : { width: `${percent}%` }
                        }
                      />
                    </div>
                    {installing.downloaded_mb > 0 && (
                      <div className="pack-detail">
                        {installing.downloaded_mb.toFixed(0)} MB
                        {installing.total_mb
                          ? ` of ${installing.total_mb.toFixed(0)} MB`
                          : ""}
                      </div>
                    )}
                  </div>
                )}

              </div>
            );
          })}
        </div>

      </div>
    </>
  );
}


/* =========================================================
   SOURCE CONTROL PANEL
   (local snapshots kept inside Barkalmo, not the git CLI)
========================================================= */

function GitPanel({
  changes,
  commits,
  message,
  setMessage,
  onCommit,
  onDiscard,
  onOpen,
}) {

  return (
    <>
      <div className="explorer-title">
        <span>SOURCE CONTROL</span>
        <span className="branch-pill">main</span>
      </div>

      <div className="panel-body">

        <textarea
          className="panel-input commit-input"
          placeholder="Commit message"
          rows={3}
          value={message}
          onChange={e => setMessage(e.target.value)}
        />

        <button
          className="commit-button"
          disabled={!changes.length}
          onClick={onCommit}
        >
          Commit {changes.length ? `(${changes.length})` : ""}
        </button>

        <div className="panel-scroll">

          <div className="panel-heading">
            CHANGES ({changes.length})
          </div>

          {changes.length === 0 && (
            <div className="panel-note">
              No changes. Edit and save a file to see it here.
            </div>
          )}

          {changes.map(change => (
            <div
              key={change.file.id}
              className="change-row"
              onClick={() => onOpen(change.file, 0)}
              title={change.file.id}
            >
              <span className="result-name">{change.file.id}</span>

              <button
                className="change-discard"
                title="Discard changes"
                onClick={event => {
                  event.stopPropagation();
                  if (window.confirm(`Discard changes to ${change.file.id}?`)) {
                    onDiscard(change);
                  }
                }}
              >
                Discard
              </button>

              <span className={`change-status s-${change.status}`}>
                {change.status}
              </span>
            </div>
          ))}

          <div className="panel-heading">HISTORY</div>

          {commits.map(commit => (
            <div key={commit.id} className="commit-row">
              <div className="commit-message">{commit.message}</div>
              <div className="commit-meta">
                {commit.id.slice(0, 7)} · {commit.count} file
                {commit.count === 1 ? "" : "s"} · {commit.time}
              </div>
            </div>
          ))}

        </div>

      </div>
    </>
  );
}


/* =========================================================
   FILE TREE
========================================================= */

function FileTree({
  files,
  onOpen,
  level,
}) {

  return (

    <>

      {files.map(file => (

        <FileTreeItem
          key={file.id}
          file={file}
          onOpen={onOpen}
          level={level}
        />

      ))}

    </>

  );
}


function FileTreeItem({
  file,
  onOpen,
  level,
}) {

  const [expanded, setExpanded] =
    useState(true);


  if (file.type === "folder") {

    return (

      <>

        <div
          className="tree-item folder"
          style={{
            paddingLeft:
              `${10 + level * 16}px`,
          }}
          onClick={() =>
            setExpanded(!expanded)
          }
        >

          {expanded ? (
            <ChevronDown size={14} />
          ) : (
            <ChevronRight size={14} />
          )}

          <span>
            📁
          </span>

          <span>
            {file.name}
          </span>

        </div>


        {expanded &&
          file.children && (

            <FileTree
              files={file.children}
              onOpen={onOpen}
              level={level + 1}
            />

          )}

      </>

    );
  }


  return (

    <div
      className="tree-item file"
      style={{
        paddingLeft:
          `${28 + level * 16}px`,
      }}
      onClick={() =>
        onOpen(file)
      }
    >

      <span className="file-language-icon">

        {getLanguageIcon(
          file.name
        )}

      </span>

      <span>
        {file.name}
      </span>

    </div>

  );
}


/* =========================================================
   HELPERS
========================================================= */

const SKIP_DIRS = new Set([
  "node_modules", ".git", "target", "dist", "build", "out",
  "__pycache__", ".venv", "venv", ".idea", ".vscode", ".next",
]);

const BINARY_EXT =
  /\.(png|jpe?g|gif|bmp|ico|icns|webp|pdf|zip|gz|tar|7z|rar|exe|dll|so|dylib|bin|class|jar|o|obj|pyc|woff2?|ttf|otf|eot|mp3|mp4|mov|avi|wav|psd|db|sqlite)$/i;

const MAX_FILES = 1500;
const MAX_FILE_BYTES = 512 * 1024;

function shouldSkipPath(parts, size) {
  const dirs = parts.slice(0, -1);
  const name = parts[parts.length - 1];

  return (
    dirs.some(d => SKIP_DIRS.has(d)) ||
    BINARY_EXT.test(name) ||
    size > MAX_FILE_BYTES
  );
}

async function readDirectory(handle) {
  const entries = [];

  async function walk(dir, prefix) {
    for await (const [name, child] of dir.entries()) {
      if (entries.length >= MAX_FILES) {
        return;
      }

      const path = prefix ? `${prefix}/${name}` : name;

      if (child.kind === "directory") {
        if (!SKIP_DIRS.has(name)) {
          await walk(child, path);
        }
        continue;
      }

      if (BINARY_EXT.test(name)) {
        continue;
      }

      const file = await child.getFile();
      if (file.size > MAX_FILE_BYTES) {
        continue;
      }

      const content = await file.text();
      if (!content.includes("\u0000")) {
        entries.push({ path, content });
      }
    }
  }

  await walk(handle, "");
  return entries;
}

function buildTree(entries) {
  const root = [];

  for (const entry of entries) {
    const parts = entry.path.split("/");
    let level = root;
    let acc = "";

    parts.forEach((part, index) => {
      acc = acc ? `${acc}/${part}` : part;

      if (index === parts.length - 1) {
        level.push({
          id: entry.path,
          name: part,
          type: "file",
          language: detectLanguage(part),
          content: entry.content,
        });
        return;
      }

      let folder = level.find(
        n => n.type === "folder" && n.name === part
      );

      if (!folder) {
        folder = { id: acc, name: part, type: "folder", children: [] };
        level.push(folder);
      }

      level = folder.children;
    });
  }

  const sortLevel = nodes => {
    nodes.sort((a, b) =>
      a.type !== b.type
        ? a.type === "folder" ? -1 : 1
        : a.name.localeCompare(b.name)
    );
    nodes.forEach(n => n.children && sortLevel(n.children));
  };

  sortLevel(root);
  return root;
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i=0;i<bytes.length;i+=32768) binary += String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(binary);
}
function parseDelimitedText(text, delimiter=",") {
  const rows=[]; let row=[]; let cell=""; let quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(ch===delimiter&&!quoted){row.push(cell);cell="";}else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&text[i+1]==="\n")i++;row.push(cell);if(row.some(v=>v!==""))rows.push(row);row=[];cell="";}else cell+=ch;}
  if(cell!==""||row.length){row.push(cell);rows.push(row);}
  if(!rows.length)return [];
  const headers=rows[0].map((h,i)=>String(h||("Column "+(i+1))));
  return rows.slice(1).map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]??""])));
}
function rowsToCsv(rows) {
  if(!rows.length)return "";
  const headers=Object.keys(rows[0]);
  const quote=value=>{const s=String(value??"");return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  return [headers.map(quote).join(","),...rows.map(row=>headers.map(key=>quote(row[key])).join(","))].join("\r\n");
}
async function parseXlsxWorkbook(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength); let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65558);i--){if(view.getUint32(i,true)===0x06054b50){end=i;break;}}
  if(end<0)throw new Error("Invalid XLSX workbook.");
  const count=view.getUint16(end+10,true),offset=view.getUint32(end+16,true),entries=new Map();let p=offset;
  for(let i=0;i<count;i++){if(view.getUint32(p,true)!==0x02014b50)throw new Error("Invalid XLSX directory.");const method=view.getUint16(p+10,true),size=view.getUint32(p+20,true),nl=view.getUint16(p+28,true),el=view.getUint16(p+30,true),cl=view.getUint16(p+32,true),local=view.getUint32(p+42,true);entries.set(new TextDecoder().decode(bytes.subarray(p+46,p+46+nl)),{method,size,local});p+=46+nl+el+cl;}
  const decoder=new TextDecoder();
  async function read(path){const entry=entries.get(path);if(!entry)return null;const o=entry.local,n=view.getUint16(o+26,true),x=view.getUint16(o+28,true),raw=bytes.subarray(o+30+n+x,o+30+n+x+entry.size);if(entry.method===0)return decoder.decode(raw);if(entry.method!==8)throw new Error("Unsupported XLSX compression.");if(typeof DecompressionStream==="undefined")throw new Error("This browser does not support XLSX decompression.");const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));return decoder.decode(await new Response(stream).arrayBuffer());}
  const xml=source=>new DOMParser().parseFromString(source,"application/xml"),workbookText=await read("xl/workbook.xml"),relsText=await read("xl/_rels/workbook.xml.rels");if(!workbookText||!relsText)throw new Error("Workbook metadata missing.");
  const workbook=xml(workbookText),rels=xml(relsText),relMap=new Map(Array.from(rels.getElementsByTagName("Relationship")).map(r=>[r.getAttribute("Id"),r.getAttribute("Target")]));
  const sharedText=await read("xl/sharedStrings.xml"),shared=sharedText?Array.from(xml(sharedText).getElementsByTagName("si")).map(si=>Array.from(si.getElementsByTagName("t")).map(t=>t.textContent).join("")):[],sheets=[];
  for(const sh of Array.from(workbook.getElementsByTagName("sheet"))){const name=sh.getAttribute("name"),target=relMap.get(sh.getAttribute("r:id"));if(!target)continue;const path=target.startsWith("/")?target.slice(1):target.startsWith("xl/")?target:"xl/"+target.replace(/^\.\//,""),source=await read(path);if(!source)continue;const doc=xml(source),matrix=[];
    for(const row of Array.from(doc.getElementsByTagName("row"))){const values=[];for(const cell of Array.from(row.getElementsByTagName("c"))){const ref=cell.getAttribute("r")||"A1",letters=ref.match(/[A-Z]+/i)?.[0]||"A";let col=0;for(const ch of letters.toUpperCase())col=col*26+ch.charCodeAt(0)-64;col--;const v=cell.getElementsByTagName("v")[0]?.textContent??"";let value=v;if(cell.getAttribute("t")==="s")value=shared[Number(v)]??"";else if(cell.getAttribute("t")==="inlineStr")value=Array.from(cell.getElementsByTagName("t")).map(t=>t.textContent).join("");else if(cell.getAttribute("t")==="b")value=v==="1";values[col]=value;}matrix.push(values);}
    const headers=(matrix.shift()||[]).map((v,i)=>String(v??("Column "+(i+1))));sheets.push({name,rows:matrix.map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]??""])))});
  }
  return sheets;
}

function DataAnalysisWorkbench({data,selectedSheet,onSelectSheet,filter,onFilter,onImport,onExport,onExportReport}) {
  const sheet=data?.sheets?.find(item=>item.name===selectedSheet)||data?.sheets?.[0];
  const rows=sheet?.rows||[];
  const filtered=rows.filter(row=>!filter||Object.values(row).some(value=>String(value??"").toLowerCase().includes(filter.toLowerCase())));
  const columns=rows.length?Object.keys(rows[0]):[];
  const numeric=columns.filter(key=>rows.some(row=>row[key]!==""&&row[key]!==null&&row[key]!==undefined&&Number.isFinite(Number(row[key]))));
  const summaries=numeric.map(key=>{
    const values=filtered.map(row=>row[key]).filter(value=>value!==""&&value!==null&&value!==undefined).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
    const count=values.length,mean=count?values.reduce((a,b)=>a+b,0)/count:0;
    const median=count?(count%2?values[(count-1)/2]:(values[count/2-1]+values[count/2])/2):0;
    const variance=count?values.reduce((sum,value)=>sum+(value-mean)**2,0)/count:0;
    return {key,count,missing:filtered.length-count,mean,median,sd:Math.sqrt(variance),min:count?values[0]:0,max:count?values[count-1]:0};
  });
  const [dependent,setDependent]=useState("");
  const [predictor,setPredictor]=useState("");
  const yKey=dependent||numeric[0]||"";
  const xKey=predictor||numeric[1]||"";
  const regression=useMemo(()=>{
    if(!xKey||!yKey||xKey===yKey)return null;
    const points=filtered.filter(row=>row[xKey]!==""&&row[yKey]!==""&&row[xKey]!==null&&row[yKey]!==null&&row[xKey]!==undefined&&row[yKey]!==undefined).map(row=>({x:Number(row[xKey]),y:Number(row[yKey])})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    if(points.length<3)return {error:"At least three complete numeric pairs are required."};
    const mx=points.reduce((s,p)=>s+p.x,0)/points.length,my=points.reduce((s,p)=>s+p.y,0)/points.length;
    const sxx=points.reduce((s,p)=>s+(p.x-mx)**2,0),syy=points.reduce((s,p)=>s+(p.y-my)**2,0),sxy=points.reduce((s,p)=>s+(p.x-mx)*(p.y-my),0);
    if(!sxx)return {error:"The predictor has no variation."};
    const slope=sxy/sxx,intercept=my-slope*mx,r=syy?sxy/Math.sqrt(sxx*syy):0;
    const sse=points.reduce((s,p)=>s+(p.y-(intercept+slope*p.x))**2,0);
    return {n:points.length,slope,intercept,r,r2:r*r,rmse:Math.sqrt(sse/points.length)};
  },[filtered,xKey,yKey]);
  const correlation=numeric.slice(0,8).map(a=>({key:a,values:numeric.slice(0,8).map(b=>{
    const pairs=filtered.map(row=>[row[a],row[b]]).filter(pair=>pair[0]!==""&&pair[1]!==""&&pair[0]!==null&&pair[1]!==null).map(pair=>pair.map(Number)).filter(pair=>pair.every(Number.isFinite));
    if(pairs.length<2)return null;
    const ax=pairs.reduce((s,p)=>s+p[0],0)/pairs.length,bx=pairs.reduce((s,p)=>s+p[1],0)/pairs.length;
    const cov=pairs.reduce((s,p)=>s+(p[0]-ax)*(p[1]-bx),0),va=pairs.reduce((s,p)=>s+(p[0]-ax)**2,0),vb=pairs.reduce((s,p)=>s+(p[1]-bx)**2,0);
    return va&&vb?cov/Math.sqrt(va*vb):null;
  })}));
  const chartKey=numeric[0],chartRows=chartKey?filtered.slice(0,12).map((row,index)=>({label:String(row[columns[0]]??(index+1)),value:Number(row[chartKey])})).filter(item=>Number.isFinite(item.value)):[];
  const chartMax=Math.max(1,...chartRows.map(item=>Math.abs(item.value)));
  const report=()=>{
    const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
    const summaryRows=summaries.map(item=>"<tr><td>"+esc(item.key)+"</td><td>"+item.count+"</td><td>"+item.missing+"</td><td>"+item.mean.toFixed(4)+"</td><td>"+item.median.toFixed(4)+"</td><td>"+item.sd.toFixed(4)+"</td><td>"+item.min+"</td><td>"+item.max+"</td></tr>").join("");
    const corrRows=correlation.map(item=>"<tr><th>"+esc(item.key)+"</th>"+item.values.map(value=>"<td>"+(value===null?"—":value.toFixed(3))+"</td>").join("")+"</tr>").join("");
    const corrHead=correlation.length?"<tr><th>Variable</th>"+correlation.map(item=>"<th>"+esc(item.key)+"</th>").join("")+"</tr>":"";
    const reg=regression&&!regression.error?"<p>Outcome: <b>"+esc(yKey)+"</b>; predictor: <b>"+esc(xKey)+"</b>; N="+regression.n+"; intercept="+regression.intercept.toFixed(5)+"; slope="+regression.slope.toFixed(5)+"; r="+regression.r.toFixed(5)+"; R²="+regression.r2.toFixed(5)+"; RMSE="+regression.rmse.toFixed(5)+".</p>":"<p>Regression not estimated: "+esc(regression?.error||"Select two numeric variables.")+"</p>";
    return "<!doctype html><html><head><meta charset='utf-8'><title>"+esc(data?.name||"Dataset")+" analysis report</title><style>body{font:14px/1.5 Arial,sans-serif;color:#182235;margin:36px}h1,h2{color:#20345b}table{border-collapse:collapse;width:100%;margin:12px 0 24px;font-size:12px}th,td{border:1px solid #ccd3df;padding:7px;text-align:left}th{background:#eef2f8}small{color:#65728a}</style></head><body><h1>Data analysis report</h1><p><b>Dataset:</b> "+esc(data?.name)+" · <b>Sheet:</b> "+esc(sheet?.name)+" · <b>Rows analysed:</b> "+filtered.length+" · <b>Columns:</b> "+columns.length+"</p><small>Generated by Barkalmo Code Studio on "+new Date().toISOString()+"</small><h2>Descriptive statistics</h2><table><tr><th>Variable</th><th>N</th><th>Missing</th><th>Mean</th><th>Median</th><th>Std. dev.</th><th>Min</th><th>Max</th></tr>"+summaryRows+"</table><h2>Correlation matrix (Pearson)</h2><table>"+corrHead+corrRows+"</table><h2>Simple linear regression</h2>"+reg+"<h2>Method notes</h2><p>Statistics are calculated in this browser from the currently filtered rows. Standard deviation is population standard deviation. Regression is ordinary least squares with one predictor; no causal interpretation or inferential p-values are provided.</p></body></html>";
  };
  return <div className="analysis-workbench">
    <header className="analysis-header"><div><div className="analysis-eyebrow">BARKALMO / DATA SCIENCE</div><h2><BarChart3 size={22}/> Data Analysis Workbench</h2><p>Explore data, calculate descriptive statistics, correlations and simple linear regression locally.</p></div><div className="analysis-actions"><button className="modal-secondary" onClick={()=>onExportReport(report(),(data?.name||"dataset").replace(/\.[^.]+$/,"")+"-analysis-report.html")} disabled={!data}><Download size={13}/> Export report</button><button className="modal-primary" onClick={onImport}><Upload size={14}/> Import dataset</button></div></header>
    {!data ? <div className="analysis-empty"><FileSpreadsheet size={44}/><h3>No dataset loaded</h3><p>Import an .xlsx workbook, .csv file, or .tsv file. Excel workbooks are parsed sheet-by-sheet in your browser.</p><button className="modal-primary" onClick={onImport}>Choose data file</button></div> : <>
      <div className="analysis-dataset-bar"><div><strong>{data.name}</strong><span>{rows.length.toLocaleString()} rows · {columns.length} columns · {data.sheets.length} sheet(s)</span></div><div className="analysis-actions">{data.sheets.length>1&&<select value={sheet?.name||""} onChange={event=>onSelectSheet(event.target.value)}>{data.sheets.map(item=><option key={item.name} value={item.name}>{item.name}</option>)}</select>}<button className="modal-secondary" onClick={()=>onExport(filtered,(data.name||"dataset").replace(/\.[^.]+$/,"")+"-"+(sheet?.name||"data")+".csv")} disabled={!rows.length}><Download size={13}/> Export CSV</button></div></div>
      <div className="analysis-metrics"><div><span>Rows</span><strong>{rows.length.toLocaleString()}</strong></div><div><span>Columns</span><strong>{columns.length}</strong></div><div><span>Numeric fields</span><strong>{numeric.length}</strong></div><div><span>Filtered rows</span><strong>{filtered.length.toLocaleString()}</strong></div></div>
      <section className="analysis-section"><div className="analysis-section-heading"><h3>Data preview</h3><input value={filter} onChange={event=>onFilter(event.target.value)} placeholder="Filter rows across all columns…"/></div><div className="analysis-table-wrap"><table className="analysis-table"><thead><tr>{columns.map(col=><th key={col}>{col}</th>)}</tr></thead><tbody>{filtered.slice(0,250).map((row,i)=><tr key={i}>{columns.map(col=><td key={col}>{String(row[col]??"")}</td>)}</tr>)}</tbody></table>{filtered.length>250&&<p className="panel-note">Showing 250 rows. Export CSV for the full filtered result.</p>}</div></section>
      <section className="analysis-section"><h3>Descriptive statistics</h3>{summaries.length?<div className="analysis-table-wrap"><table className="analysis-table"><thead><tr>{["Variable","N","Missing","Mean","Median","Std. dev.","Min","Max"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{summaries.map(item=><tr key={item.key}><td>{item.key}</td><td>{item.count}</td><td>{item.missing}</td><td>{item.mean.toFixed(3)}</td><td>{item.median.toFixed(3)}</td><td>{item.sd.toFixed(3)}</td><td>{item.min}</td><td>{item.max}</td></tr>)}</tbody></table></div>:<p className="panel-note">No numeric columns detected.</p>}</section>
      <section className="analysis-section"><h3>Correlation matrix · Pearson r</h3>{correlation.length>1?<div className="analysis-table-wrap"><table className="analysis-table"><thead><tr><th>Variable</th>{correlation.map(item=><th key={item.key}>{item.key}</th>)}</tr></thead><tbody>{correlation.map(item=><tr key={item.key}><th>{item.key}</th>{item.values.map((value,index)=><td key={index}>{value===null?"—":value.toFixed(3)}</td>)}</tr>)}</tbody></table></div>:<p className="panel-note">At least two numeric columns are needed.</p>}</section>
      <section className="analysis-section"><h3>Simple linear regression · OLS</h3><div className="analysis-regression-controls"><label>Outcome (Y)<select value={yKey} onChange={event=>setDependent(event.target.value)}>{numeric.map(key=><option key={key} value={key}>{key}</option>)}</select></label><label>Predictor (X)<select value={xKey} onChange={event=>setPredictor(event.target.value)}>{numeric.map(key=><option key={key} value={key}>{key}</option>)}</select></label></div>{regression?.error?<p className="panel-note">{regression.error}</p>:regression?<div className="analysis-summary-grid"><article><strong>Observations</strong><span>{regression.n}</span></article><article><strong>Intercept</strong><span>{regression.intercept.toFixed(4)}</span></article><article><strong>Slope</strong><span>{regression.slope.toFixed(4)}</span></article><article><strong>R²</strong><span>{regression.r2.toFixed(4)}</span></article><article><strong>Pearson r</strong><span>{regression.r.toFixed(4)}</span></article><article><strong>RMSE</strong><span>{regression.rmse.toFixed(4)}</span></article></div>:<p className="panel-note">Select two numeric variables to estimate a regression.</p>}<p className="panel-note">Exploratory OLS only: one predictor, complete numeric pairs, no p-values, confidence intervals, or causal claims.</p></section>
      {chartRows.length>0&&<section className="analysis-section"><h3>Quick chart · {chartKey} (first 12 filtered rows)</h3><div className="analysis-bars">{chartRows.map((item,index)=><div className="analysis-bar-row" key={index}><span title={item.label}>{item.label}</span><div><i style={{width:Math.max(2,Math.abs(item.value)/chartMax*100)+"%"}} /></div><strong>{item.value.toLocaleString()}</strong></div>)}</div></section>}
      <section className="analysis-section"><h3>Starter analysis scripts</h3><div className="analysis-script-grid"><div><strong>Python / pandas</strong><pre>{'import pandas as pd\ndf = pd.read_csv("data.csv")\nprint(df.describe(include="all"))\nprint(df.corr(numeric_only=True))'}</pre></div><div><strong>R</strong><pre>{'data <- read.csv("data.csv")\nsummary(data)\ncor(data[sapply(data, is.numeric)])\nsummary(lm(y ~ x, data=data))'}</pre></div><div><strong>Stata</strong><pre>{'import delimited "data.csv", clear\ndescribe\nsummarize\ncorrelate\nregress y x'}</pre></div></div><p className="panel-note">Starter snippets only. Running scripts still requires the corresponding installed local runtime.</p></section>
    </>}
  </div>;
}
function flattenFiles(files) {
  const out = [];

  for (const file of files) {
    if (file.type === "folder") {
      out.push(...flattenFiles(file.children || []));
    } else {
      out.push(file);
    }
  }

  return out;
}

function removeFile(files, id) {
  return files
    .filter(file => file.id !== id)
    .map(file =>
      file.children
        ? { ...file, children: removeFile(file.children, id) }
        : file
    );
}


function findFile(
  files,
  id
) {

  for (
    const file of files
  ) {

    if (
      file.id === id
    ) {
      return file;
    }

    if (
      file.children
    ) {

      const found =
        findFile(
          file.children,
          id
        );

      if (found) {
        return found;
      }

    }

  }

  return null;
}


function updateFile(
  files,
  id,
  content
) {

  return files.map(file => {

    if (
      file.id === id
    ) {

      return {
        ...file,
        content,
      };

    }

    if (
      file.children
    ) {

      return {
        ...file,

        children:
          updateFile(
            file.children,
            id,
            content
          ),

      };

    }

    return file;

  });

}


function updateLanguage(
  files,
  id,
  language
) {

  return files.map(file => {

    if (
      file.id === id
    ) {

      return {
        ...file,
        language,
      };

    }

    if (
      file.children
    ) {

      return {
        ...file,

        children:
          updateLanguage(
            file.children,
            id,
            language
          ),

      };

    }

    return file;

  });

}


function detectLanguage(
  filename
) {

  const extension =
    filename
      .substring(
        filename.lastIndexOf(".")
      )
      .toLowerCase();


  const language =
    LANGUAGES.find(
      item =>
        item.extension.toLowerCase() ===
        extension
    );


  return language
    ? language.id
    : "plaintext";

}


function getLanguageIcon(
  filename
) {

  const language =
    LANGUAGES.find(
      item =>
        filename
          .toLowerCase()
          .endsWith(
            item.extension.toLowerCase()
          )
    );


  if (
    language
  ) {

    return language.icon;

  }


  if (
    filename.endsWith(".html")
  ) {

    return "HTML";

  }


  if (
    filename.endsWith(".css")
  ) {

    return "CSS";

  }


  if (
    filename.endsWith(".json")
  ) {

    return "{}";

  }


  return "•";

}


export default App;