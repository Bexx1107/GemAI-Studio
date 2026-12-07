// ── Server-side image storage API ──
// Images are stored on the server's disk, scoped per authenticated user.
// The server handles auth, quota enforcement, and auto-pruning.

const MAX_STORAGE_BYTES = 20 * 1024 * 1024 * 1024; // 20GB per user

// Get storage usage stats for the current user
export async function getStorageStats() {
  const res = await fetch('/api/storage/stats', { credentials: 'same-origin' });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to get storage stats');
  return res.json();
}

// Save a generated image to the server
export async function saveImage({ base64, mimeType, subTab, model, prompt, text, apiPayload }) {
  // Sanitize payload: replace large base64 blobs with size placeholders
  let sanitizedPayload = null;
  if (apiPayload) {
    try {
      sanitizedPayload = JSON.parse(JSON.stringify(apiPayload), (key, value) => {
        if (key === 'data' && typeof value === 'string' && value.length > 200) {
          return `[BASE64_IMAGE: ${value.length} chars]`;
        }
        return value;
      });
    } catch { sanitizedPayload = null; }
  }

  const res = await fetch('/api/images', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64,
      mimeType,
      subTab: subTab || 'unknown',
      model: model || 'unknown',
      prompt: prompt || '',
      text: text || '',
      apiPayload: sanitizedPayload,
    }),
  });

  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to save image');
  return res.json();
}

// List all images for the current user (metadata only, no base64)
export async function listImages() {
  const res = await fetch('/api/images', { credentials: 'same-origin' });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to list images');
  return res.json();
}

// Delete an image by ID
export async function deleteImage(id) {
  const res = await fetch(`/api/images/${id}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to delete image');
  return res.json();
}

// Get the URL to display an image (served from server disk)
export function getImageUrl(id) {
  return `/api/images/${id}/file`;
}

// Get the URL for a compressed thumbnail (400px JPEG)
export function getThumbUrl(id) {
  return `/api/images/${id}/thumb`;
}

// =============================================================================
// Stitcher Project API
// =============================================================================

// List all projects (lightweight index)
export async function listProjects() {
  const res = await fetch('/api/projects', { credentials: 'same-origin' });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to list projects');
  return res.json();
}

// Create a new project
export async function createProject(data) {
  const res = await fetch('/api/projects', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create project');
  }
  return res.json();
}

// Load full project state
export async function loadProject(id) {
  const res = await fetch(`/api/projects/${id}`, { credentials: 'same-origin' });
  if (res.status === 401) throw new Error('Not authenticated');
  if (res.status === 404) throw new Error('Project not found');
  if (!res.ok) throw new Error('Failed to load project');
  return res.json();
}

// Update project state
export async function updateProject(id, data) {
  const res = await fetch(`/api/projects/${id}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update project');
  }
  return res.json();
}

// Delete a project
export async function deleteProject(id) {
  const res = await fetch(`/api/projects/${id}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to delete project');
  return res.json();
}

// Upload a layer image
export async function uploadLayerImage(projectId, layerId, base64, mimeType) {
  const res = await fetch(`/api/projects/${projectId}/layers/${layerId}/image`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base64, mimeType }),
  });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) throw new Error('Failed to upload layer image');
  return res.json();
}

// Import a .dmd project file
export async function importProject(dmdData) {
  const res = await fetch('/api/projects/import', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dmdData),
  });
  if (res.status === 401) throw new Error('Not authenticated');
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to import project');
  }
  return res.json();
}

// URL helpers for project resources
export function getProjectThumbUrl(id) {
  return `/api/projects/${id}/thumb`;
}

export function getProjectSourceUrl(id) {
  return `/api/projects/${id}/source`;
}

export function getProjectLayerUrl(projectId, layerId) {
  return `/api/projects/${projectId}/layer/${layerId}`;
}

export function getProjectRefUrl(projectId, index) {
  return `/api/projects/${projectId}/ref/${index}`;
}

export function getProjectExportUrl(id) {
  return `/api/projects/${id}/export`;
}
