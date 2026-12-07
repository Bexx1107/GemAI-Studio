package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"sync"
	"time"
)

type ProjectIndexEntry struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	LayerCount int    `json:"layerCount"`
	CreatedAt  int64  `json:"createdAt"`
	UpdatedAt  int64  `json:"updatedAt"`
}

type ProjectEntityRef struct {
	Name        string `json:"name"`
	Instruction string `json:"instruction"`
	MimeType    string `json:"mimeType"`
	Filename    string `json:"filename,omitempty"`
	Base64      string `json:"base64,omitempty"`
}

type ProjectLayer struct {
	ID             string `json:"id"`
	Prompt         string `json:"prompt"`
	Visible        bool   `json:"visible"`
	FeatherRadius  int    `json:"featherRadius"`
	Opacity        int    `json:"opacity"`
	Selection      any    `json:"selection"`
	Transform      any    `json:"transform"`
	CropInsets     any    `json:"cropInsets"`
	FlipH          bool   `json:"flipH"`
	FlipV          bool   `json:"flipV"`
	Adjustments    any    `json:"adjustments,omitempty"`
	ResultMimeType string `json:"resultMimeType,omitempty"`
	ResultFilename string `json:"resultFilename,omitempty"`
	ResultBase64   string `json:"resultBase64,omitempty"`
}

type ProjectFile struct {
	ID                 string             `json:"id"`
	Name               string             `json:"name"`
	SourceMimeType     string             `json:"sourceMimeType"`
	SourceFilename     string             `json:"sourceFilename,omitempty"`
	SourceBase64       string             `json:"sourceBase64,omitempty"`
	ModelKey           string             `json:"modelKey"`
	EditPrompt         string             `json:"editPrompt"`
	AspectMode         string             `json:"aspectMode"`
	FeatherRadius      int                `json:"featherRadius"`
	Resolution         string             `json:"resolution"`
	EntityRefs         []ProjectEntityRef `json:"entityRefs"`
	Layers             []ProjectLayer     `json:"layers"`
	PaintOverlayBase64 string             `json:"paintOverlayBase64,omitempty"`
	LayerMasks         any                `json:"layerMasks,omitempty"`
	CreatedAt          int64              `json:"createdAt"`
	UpdatedAt          int64              `json:"updatedAt"`
}

var projMu sync.Mutex

func (a *App) projectDir(id string) string {
	return filepath.Join(a.projectsDir, sanitizeID(id))
}

func (a *App) persistProject(id string, p *ProjectFile, isCreate bool) error {
	dir := a.projectDir(id)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	now := time.Now().UnixMilli()
	p.ID = id
	if isCreate || p.CreatedAt == 0 {
		p.CreatedAt = now
	}
	p.UpdatedAt = now
	if p.Name == "" {
		p.Name = "Untitled Project"
	}

	// Write source image to disk if provided
	if p.SourceBase64 != "" {
		if raw, err := base64.StdEncoding.DecodeString(stripDataURLPrefix(p.SourceBase64)); err == nil {
			ext := extFromMime(p.SourceMimeType)
			p.SourceFilename = "source" + ext
			_ = os.WriteFile(filepath.Join(dir, p.SourceFilename), raw, 0o644)
			if thumb, err := makeThumbnailJPEG(raw, 400); err == nil {
				_ = os.WriteFile(filepath.Join(dir, "thumb.jpg"), thumb, 0o644)
			}
		}
		p.SourceBase64 = ""
	}

	// Write entity refs
	for i := range p.EntityRefs {
		if p.EntityRefs[i].Base64 != "" {
			if raw, err := base64.StdEncoding.DecodeString(stripDataURLPrefix(p.EntityRefs[i].Base64)); err == nil {
				ext := extFromMime(p.EntityRefs[i].MimeType)
				fn := fmt.Sprintf("ref_%d%s", i, ext)
				p.EntityRefs[i].Filename = fn
				_ = os.WriteFile(filepath.Join(dir, fn), raw, 0o644)
			}
			p.EntityRefs[i].Base64 = ""
		}
	}

	// Write layer images
	for i := range p.Layers {
		if p.Layers[i].ResultBase64 != "" {
			if raw, err := base64.StdEncoding.DecodeString(stripDataURLPrefix(p.Layers[i].ResultBase64)); err == nil {
				ext := extFromMime(p.Layers[i].ResultMimeType)
				fn := "layer_" + sanitizeID(p.Layers[i].ID) + ext
				p.Layers[i].ResultFilename = fn
				_ = os.WriteFile(filepath.Join(dir, fn), raw, 0o644)
			}
			p.Layers[i].ResultBase64 = ""
		}
	}

	data, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "project.json"), data, 0o644)
}

func (a *App) readProject(id string) (*ProjectFile, error) {
	data, err := os.ReadFile(filepath.Join(a.projectDir(id), "project.json"))
	if err != nil {
		return nil, err
	}
	var p ProjectFile
	if err := json.Unmarshal(data, &p); err != nil {
		return nil, err
	}
	return &p, nil
}

func (a *App) handleListProjects(w http.ResponseWriter, r *http.Request) {
	projMu.Lock()
	defer projMu.Unlock()

	entries, err := os.ReadDir(a.projectsDir)
	if err != nil {
		writeJSON(w, http.StatusOK, []ProjectIndexEntry{})
		return
	}
	var list []ProjectIndexEntry
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if p, err := a.readProject(e.Name()); err == nil {
			list = append(list, ProjectIndexEntry{
				ID:         p.ID,
				Name:       p.Name,
				LayerCount: len(p.Layers),
				CreatedAt:  p.CreatedAt,
				UpdatedAt:  p.UpdatedAt,
			})
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].UpdatedAt > list[j].UpdatedAt })
	if list == nil {
		list = []ProjectIndexEntry{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (a *App) handleCreateProject(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 200<<20)
	var p ProjectFile
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid JSON")
		return
	}
	id := randomID("proj")
	projMu.Lock()
	err := a.persistProject(id, &p, true)
	projMu.Unlock()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "project": p})
}

func (a *App) handleImportProject(w http.ResponseWriter, r *http.Request) {
	a.handleCreateProject(w, r)
}

func (a *App) handleGetProject(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	projMu.Lock()
	p, err := a.readProject(id)
	projMu.Unlock()
	if err != nil {
		writeErr(w, http.StatusNotFound, "Project not found")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (a *App) handleUpdateProject(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 200<<20)
	id := sanitizeID(r.PathValue("id"))
	var p ProjectFile
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid JSON")
		return
	}
	projMu.Lock()
	existing, _ := a.readProject(id)
	if existing != nil {
		p.CreatedAt = existing.CreatedAt
		if p.SourceFilename == "" && p.SourceBase64 == "" {
			p.SourceFilename = existing.SourceFilename
			p.SourceMimeType = existing.SourceMimeType
		}
	}
	err := a.persistProject(id, &p, false)
	projMu.Unlock()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "project": p})
}

func (a *App) handleDeleteProject(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	projMu.Lock()
	err := os.RemoveAll(a.projectDir(id))
	projMu.Unlock()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (a *App) handleGetProjectSource(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	p, err := a.readProject(id)
	if err != nil || p.SourceFilename == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", p.SourceMimeType)
	http.ServeFile(w, r, filepath.Join(a.projectDir(id), p.SourceFilename))
}

func (a *App) handleGetProjectLayer(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	layerID := sanitizeID(r.PathValue("layerId"))
	p, err := a.readProject(id)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	for _, l := range p.Layers {
		if sanitizeID(l.ID) == layerID && l.ResultFilename != "" {
			w.Header().Set("Content-Type", l.ResultMimeType)
			http.ServeFile(w, r, filepath.Join(a.projectDir(id), l.ResultFilename))
			return
		}
	}
	http.NotFound(w, r)
}

func (a *App) handleGetProjectRef(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	idx, err := strconv.Atoi(r.PathValue("index"))
	if err != nil || idx < 0 {
		http.NotFound(w, r)
		return
	}
	p, err := a.readProject(id)
	if err != nil || idx >= len(p.EntityRefs) || p.EntityRefs[idx].Filename == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", p.EntityRefs[idx].MimeType)
	http.ServeFile(w, r, filepath.Join(a.projectDir(id), p.EntityRefs[idx].Filename))
}

func (a *App) handleUploadLayerImage(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 50<<20)
	id := sanitizeID(r.PathValue("id"))
	layerID := sanitizeID(r.PathValue("layerId"))
	var body struct {
		Base64   string `json:"base64"`
		MimeType string `json:"mimeType"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Base64 == "" {
		writeErr(w, http.StatusBadRequest, "Invalid layer image payload")
		return
	}
	raw, err := base64.StdEncoding.DecodeString(stripDataURLPrefix(body.Base64))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid base64")
		return
	}
	ext := extFromMime(body.MimeType)
	fn := "layer_" + layerID + ext
	if err := os.WriteFile(filepath.Join(a.projectDir(id), fn), raw, 0o644); err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "filename": fn})
}

func (a *App) handleGetProjectThumb(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	thumb := filepath.Join(a.projectDir(id), "thumb.jpg")
	if _, err := os.Stat(thumb); err == nil {
		w.Header().Set("Content-Type", "image/jpeg")
		http.ServeFile(w, r, thumb)
		return
	}
	a.handleGetProjectSource(w, r)
}

func (a *App) handleExportProject(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	dir := a.projectDir(id)
	p, err := a.readProject(id)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Project not found")
		return
	}
	// Re-hydrate base64 blobs for self-contained .dmd export
	if p.SourceFilename != "" {
		if raw, err := os.ReadFile(filepath.Join(dir, p.SourceFilename)); err == nil {
			p.SourceBase64 = base64.StdEncoding.EncodeToString(raw)
		}
	}
	for i := range p.EntityRefs {
		if p.EntityRefs[i].Filename != "" {
			if raw, err := os.ReadFile(filepath.Join(dir, p.EntityRefs[i].Filename)); err == nil {
				p.EntityRefs[i].Base64 = base64.StdEncoding.EncodeToString(raw)
			}
		}
	}
	for i := range p.Layers {
		if p.Layers[i].ResultFilename != "" {
			if raw, err := os.ReadFile(filepath.Join(dir, p.Layers[i].ResultFilename)); err == nil {
				p.Layers[i].ResultBase64 = base64.StdEncoding.EncodeToString(raw)
			}
		}
	}

	exportObj := map[string]any{
		"type":               "dmd-stitcher-project",
		"version":            1,
		"name":               p.Name,
		"sourceBase64":       p.SourceBase64,
		"sourceMimeType":     p.SourceMimeType,
		"modelKey":           p.ModelKey,
		"editPrompt":         p.EditPrompt,
		"aspectMode":         p.AspectMode,
		"featherRadius":      p.FeatherRadius,
		"resolution":         p.Resolution,
		"entityRefs":         p.EntityRefs,
		"layers":             p.Layers,
		"paintOverlayBase64": p.PaintOverlayBase64,
		"layerMasks":         p.LayerMasks,
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.dmd"`, sanitizeID(p.Name)))
	_ = json.NewEncoder(w).Encode(exportObj)
}
