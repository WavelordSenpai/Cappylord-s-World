import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

import pkgJson from '../../server/package.json?raw';
import needsJs from '../../server/needs.js?raw';
import fallbackJs from '../../server/fallback.js?raw';
import llmJs from '../../server/llm.js?raw';
import geminiJs from '../../server/gemini.js?raw';
import worldToolsJs from '../../server/worldTools.js?raw';
import worldFoodJs from '../../server/worldFood.js?raw';
import worldEnvJs from '../../server/worldEnv.js?raw';
import awarenessJs from '../../server/awareness.js?raw';
import mailJs from '../../server/mail.js?raw';
import memoryJs from '../../server/memory.js?raw';
import brainJs from '../../server/brain.js?raw';
import serverJs from '../../server/server.js?raw';
import netlifyToml from '../../netlify.toml?raw';
import readmeMd from '../../README.md?raw';

interface BundleFile {
  path: string;
  role: string;
  content: string;
}

const BUNDLE_FILES: BundleFile[] = [
  { path: 'server/package.json', role: 'Express only, Node 20+', content: pkgJson },
  { path: 'server/server.js', role: 'Routes, auth, CORS, retry boot', content: serverJs },
  { path: 'server/brain.js', role: 'Tick loop, sleep, dream, wants', content: brainJs },
  { path: 'server/needs.js', role: 'CONFIG numbers & Trinidad clock', content: needsJs },
  { path: 'server/llm.js', role: 'Gemini & Groq rotation & stats', content: llmJs },
  { path: 'server/gemini.js', role: 'Emergent prompt, schema, sanitizer', content: geminiJs },
  { path: 'server/worldTools.js', role: 'World & door/food tools + world.json', content: worldToolsJs },
  { path: 'server/worldFood.js', role: 'Natural foods, regrow & bowl', content: worldFoodJs },
  { path: 'server/worldEnv.js', role: 'Real Trinidad time, light & weather', content: worldEnvJs },
  { path: 'server/awareness.js', role: 'Spatial senses & Pico bird friend', content: awarenessJs },
  { path: 'server/fallback.js', role: 'Rule-based zero-LLM fallback', content: fallbackJs },
  { path: 'server/memory.js', role: 'Atomic GitHub memory branch', content: memoryJs },
  { path: 'server/mail.js', role: 'Resend HTTPS API (locked recipient)', content: mailJs },
  { path: 'netlify.toml', role: 'Build & publish dist/ with security headers', content: netlifyToml },
  { path: 'README.md', role: 'Phone-only Render & Netlify guide', content: readmeMd },
];

export function FileVault() {
  const [activePath, setActivePath] = useState<string>('server/needs.js');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile = BUNDLE_FILES.find((f) => f.path === activePath) ?? BUNDLE_FILES[0];

  const handleCopy = async (file: BundleFile) => {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedPath(file.path);
      setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Fallback textarea copy for strict mobile browsers
      const ta = document.createElement('textarea');
      ta.value = file.content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedPath(file.path);
      setTimeout(() => setCopiedPath(null), 1800);
    }
  };

  const handleDownload = (file: BundleFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.path.split('/').pop() || 'file.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 pt-16 pb-4 px-4 sm:px-6 overflow-hidden flex flex-col bg-[#07111d]">
      <div className="max-w-7xl w-full mx-auto flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[300px_minmax(0,1fr)] gap-4">
        {/* File list */}
        <div className="border border-[#94b3d6]/15 rounded-xl bg-[#0b1827] overflow-y-auto shrink-0 max-h-44 lg:max-h-full">
          <div className="px-4 py-3 border-b border-[#94b3d6]/15">
            <h2 className="text-sm font-semibold text-[#eef3f8]">Deployment Files</h2>
            <p className="text-xs text-[#8ea4bc] mt-0.5">Plain JavaScript · main branch</p>
          </div>
          <div className="divide-y divide-[#94b3d6]/10">
            {BUNDLE_FILES.map((file) => {
              const selected = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setActivePath(file.path)}
                  className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#c97f4c]/18 text-[#eef3f8]'
                      : 'text-[#b7c7d8] hover:bg-[#102236]'
                  }`}
                >
                  <div className="font-mono text-xs truncate">{file.path}</div>
                  <div className="text-[11px] text-[#8ea4bc] mt-0.5 truncate">{file.role}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* File content viewer */}
        <div className="flex-1 min-h-0 border border-[#94b3d6]/15 rounded-xl bg-[#0b1827] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#94b3d6]/15 shrink-0">
            <div className="min-w-0">
              <div className="font-mono text-sm text-[#eef3f8] truncate">{activeFile.path}</div>
              <div className="text-xs text-[#8ea4bc] truncate">
                {activeFile.role} · {activeFile.content.split('\n').length} lines
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownload(activeFile)}
                className="min-h-[40px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#17304b] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => handleCopy(activeFile)}
                className="min-h-[40px] px-3.5 rounded-lg bg-[#c97f4c] text-[#09131d] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#d8905f] cursor-pointer whitespace-nowrap"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>
          <pre className="flex-1 min-h-0 overflow-auto p-4 font-mono text-xs leading-relaxed text-[#d7e3f0] bg-[#06101b] m-0 select-text">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
