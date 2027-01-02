// ============================================================================
// CAPPYLORD V1 — server/memory.js
// Reads & writes persistent state ONLY on the `memory` branch (NOT `main`),
// so Render never redeploys/restarts when diary or state saves run.
// Uses atomic Git Data API tree commits (1 commit per flush, never half-saved).
//
// >>> RENDER ENV VAR <<<
// Paste GITHUB_TOKEN in Render Dashboard -> Environment -> Add Environment Variable
//   Key:   GITHUB_TOKEN
//   Value: github_pat_xxxx (fine-grained, cappy-lord repo ONLY, Contents Read & Write)
//   Key:   GITHUB_REPO
//   Value: owner/cappy-lord
//   Key:   MEMORY_BRANCH
//   Value: memory
// ============================================================================

const API_BASE = 'https://api.github.com';

function getConfig() {
  // Paste GITHUB_TOKEN in Render Environment Variables
  const token = String(process.env.GITHUB_TOKEN || '').trim();
  const repo = String(process.env.GITHUB_REPO || '').trim();
  const branch = String(process.env.MEMORY_BRANCH || 'memory').trim();
  const mainBranch = String(process.env.MAIN_BRANCH || 'main').trim();
  if (!token || !repo || !repo.includes('/')) {
    return null;
  }
  const [owner, name] = repo.split('/');
  if (!owner || !name) return null;
  if (branch === mainBranch) {
    throw new Error('SAFETY STOP: MEMORY_BRANCH must NOT equal main (would trigger Render redeploy loop).');
  }
  return { token, repo: `${owner}/${name}`, branch, mainBranch };
}

function ghHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
    'User-Agent': 'cappylord-server/1.0',
  };
}

async function ghFetch(cfg, path, options = {}) {
  const res = await fetch(`${API_BASE}/repos/${cfg.repo}${path}`, {
    ...options,
    headers: { ...ghHeaders(cfg.token), ...(options.headers || {}) },
    signal: AbortSignal.timeout(20_000),
  });
  return res;
}

export async function ensureMemoryBranch() {
  const cfg = getConfig();
  if (!cfg) {
    throw new Error('GITHUB_TOKEN or GITHUB_REPO missing or invalid (expected owner/cappy-lord).');
  }

  // Check if memory branch already exists
  const check = await ghFetch(cfg, `/git/ref/heads/${encodeURIComponent(cfg.branch)}`);
  if (check.status === 200) {
    const data = await check.json();
    return { created: false, sha: data.object.sha };
  }
  if (check.status !== 404) {
    const txt = (await check.text()).slice(0, 200);
    throw new Error(`GitHub check failed (${check.status}): ${txt}`);
  }

  // Missing -> create memory branch from main HEAD
  const mainRef = await ghFetch(cfg, `/git/ref/heads/${encodeURIComponent(cfg.mainBranch)}`);
  if (!mainRef.ok) {
    const txt = (await mainRef.text()).slice(0, 200);
    throw new Error(`Cannot read ${cfg.mainBranch} ref (${mainRef.status}): ${txt}`);
  }
  const mainData = await mainRef.json();
  const baseSha = mainData.object.sha;

  const create = await ghFetch(cfg, '/git/refs', {
    method: 'POST',
    body: JSON.stringify({
      ref: `refs/heads/${cfg.branch}`,
      sha: baseSha,
    }),
  });
  if (!create.ok && create.status !== 422) {
    const txt = (await create.text()).slice(0, 200);
    throw new Error(`Cannot create ${cfg.branch} branch (${create.status}): ${txt}`);
  }

  return { created: true, sha: baseSha };
}

export function getMemoryRepoInfo() {
  const cfg = getConfig();
  if (!cfg) {
    return {
      configured: false,
      repo: String(process.env.GITHUB_REPO || '').trim() || null,
      branch: String(process.env.MEMORY_BRANCH || 'memory').trim(),
      mainBranch: String(process.env.MAIN_BRANCH || 'main').trim(),
    };
  }
  return {
    configured: true,
    repo: cfg.repo,
    branch: cfg.branch,
    mainBranch: cfg.mainBranch,
  };
}

export async function listMemoryDirectory(dirPath) {
  const cfg = getConfig();
  if (!cfg) throw new Error('GitHub config missing.');
  const cleanDir = String(dirPath || '').replace(/^\/+|\/+$/g, '');
  const encodedPath = cleanDir ? cleanDir.split('/').map(encodeURIComponent).join('/') : '';
  const urlPath = encodedPath
    ? `/contents/${encodedPath}?ref=${encodeURIComponent(cfg.branch)}`
    : `/contents?ref=${encodeURIComponent(cfg.branch)}`;
  const res = await ghFetch(cfg, urlPath);
  if (res.status === 404) return [];
  if (!res.ok) {
    const txt = (await res.text()).slice(0, 200);
    throw new Error(`GitHub list ${cleanDir} failed (${res.status}): ${txt}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data.map((item) => ({
    name: item.name,
    path: item.path,
    type: item.type,
    size: item.size || 0,
    htmlUrl: item.html_url || null,
  }));
}

export async function readMemoryFile(filePath) {
  const cfg = getConfig();
  if (!cfg) throw new Error('GitHub config missing.');

  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const res = await ghFetch(cfg, `/contents/${encodedPath}?ref=${encodeURIComponent(cfg.branch)}`);
  if (res.status === 404) {
    return { exists: false, content: null, sha: null };
  }
  if (!res.ok) {
    const txt = (await res.text()).slice(0, 200);
    throw new Error(`GitHub read ${filePath} failed (${res.status}): ${txt}`);
  }
  const data = await res.json();
  const content = Buffer.from(String(data.content || '').replace(/\n/g, ''), 'base64').toString('utf8');
  return { exists: true, content, sha: data.sha };
}

export async function loadBootMemory(todayDate) {
  const branchInfo = await ensureMemoryBranch();

  const stateRes = await readMemoryFile('cappy.json');
  let state = null;
  if (stateRes.exists && stateRes.content) {
    state = JSON.parse(stateRes.content);
  }

  const diaryRes = await readMemoryFile(`diary/${todayDate}.jsonl`);
  const diaryEntries = [];
  if (diaryRes.exists && diaryRes.content) {
    for (const line of diaryRes.content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        diaryEntries.push(JSON.parse(trimmed));
      } catch {
        // Ignore a single corrupted line instead of losing the whole day
      }
    }
  }

  const summaryRes = await readMemoryFile('summary.txt');
  const summaryText = summaryRes.exists && summaryRes.content ? summaryRes.content : '';

  const worldRes = await readMemoryFile('world.json');
  let world = null;
  if (worldRes.exists && worldRes.content) {
    // Throw on corrupt JSON just like cappy.json so boot retries instead of wiping the island!
    world = JSON.parse(worldRes.content);
  }

  return {
    branchCreated: branchInfo.created,
    state,
    diaryEntries,
    summaryText,
    world,
  };
}

// Atomic multi-file commit to the memory branch.
// files: Array<{ path: string, content: string }>
export async function commitMemoryBatch(files, message) {
  const cfg = getConfig();
  if (!cfg) throw new Error('GitHub config missing.');
  if (!files || files.length === 0) return { ok: true, skipped: true };

  const attempt = async () => {
    const refRes = await ghFetch(cfg, `/git/ref/heads/${encodeURIComponent(cfg.branch)}`);
    if (!refRes.ok) {
      throw new Error(`ref fetch ${refRes.status}`);
    }
    const refData = await refRes.json();
    const headSha = refData.object.sha;

    const commitRes = await ghFetch(cfg, `/git/commits/${headSha}`);
    if (!commitRes.ok) {
      throw new Error(`commit fetch ${commitRes.status}`);
    }
    const commitData = await commitRes.json();
    const baseTreeSha = commitData.tree.sha;

    const treeItems = [];
    for (const file of files) {
      const blobRes = await ghFetch(cfg, '/git/blobs', {
        method: 'POST',
        body: JSON.stringify({
          content: String(file.content),
          encoding: 'utf-8',
        }),
      });
      if (!blobRes.ok) {
        throw new Error(`blob create ${file.path} ${blobRes.status}`);
      }
      const blob = await blobRes.json();
      treeItems.push({
        path: file.path,
        mode: '100644',
        type: 'blob',
        sha: blob.sha,
      });
    }

    const treeRes = await ghFetch(cfg, '/git/trees', {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeItems,
      }),
    });
    if (!treeRes.ok) {
      throw new Error(`tree create ${treeRes.status}`);
    }
    const treeData = await treeRes.json();

    const newCommitRes = await ghFetch(cfg, '/git/commits', {
      method: 'POST',
      body: JSON.stringify({
        message: message || 'memory: save cappy state',
        tree: treeData.sha,
        parents: [headSha],
      }),
    });
    if (!newCommitRes.ok) {
      throw new Error(`new commit ${newCommitRes.status}`);
    }
    const newCommit = await newCommitRes.json();

    const updateRes = await ghFetch(cfg, `/git/refs/heads/${encodeURIComponent(cfg.branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    });
    if (updateRes.status === 422 || updateRes.status === 409) {
      return { conflict: true };
    }
    if (!updateRes.ok) {
      throw new Error(`ref update ${updateRes.status}`);
    }
    return { ok: true, sha: newCommit.sha };
  };

  let res = await attempt();
  if (res.conflict) {
    // One clean retry on fast-forward conflict
    res = await attempt();
    if (res.conflict) {
      throw new Error('GitHub memory ref conflict persisted after retry.');
    }
  }
  return res;
}
