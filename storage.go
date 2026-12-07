package main

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const maxStorageBytes int64 = 20 * 1024 * 1024 * 1024 // 20 GB

type ImageMeta struct {
	ID         string `json:"id"`
	Filename   string `json:"filename"`
	MimeType   string `json:"mimeType"`
	Size       int64  `json:"size"`
	SubTab     string `json:"subTab"`
	Model      string `json:"model"`
	Prompt     string `json:"prompt"`
	Text       string `json:"text,omitempty"`
	HasPayload bool   `json:"hasPayload,omitempty"`
	Timestamp  int64  `json:"timestamp"`
}

var imgMu sync.Mutex

func randomID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}

func extFromMime(mime string) string {
	m := strings.ToLower(mime)
	switch {
	case strings.Contains(m, "jpeg") || strings.Contains(m, "jpg"):
		return ".jpg"
	case strings.Contains(m, "webp"):
		return ".webp"
	case strings.Contains(m, "gif"):
		return ".gif"
	default:
		return ".png"
	}
}

func (a *App) imagesIndexPath() string {
	return filepath.Join(a.imagesDir, "index.json")
}

func (a *App) readImagesIndex() []ImageMeta {
	data, err := os.ReadFile(a.imagesIndexPath())
	if err != nil {
		return []ImageMeta{}
	}
	var list []ImageMeta
	if err := json.Unmarshal(data, &list); err != nil {
		return []ImageMeta{}
	}
	return list
}

func (a *App) writeImagesIndex(list []ImageMeta) error {
	data, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(a.imagesIndexPath(), data, 0o644)
}

type saveImageReq struct {
	Base64     string `json:"base64"`
	MimeType   string `json:"mimeType"`
	SubTab     string `json:"subTab"`
	Model      string `json:"model"`
	Prompt     string `json:"prompt"`
	Text       string `json:"text"`
	ApiPayload any    `json:"apiPayload"`
}

func (a *App) saveImageInternal(req saveImageReq) (ImageMeta, map[string]any, error) {
	raw, err := base64.StdEncoding.DecodeString(stripDataURLPrefix(req.Base64))
	if err != nil {
		return ImageMeta{}, nil, err
	}

	mimeType := req.MimeType
	if mimeType == "" {
		mimeType = "image/png"
	}
	id := randomID("img")
	ext := extFromMime(mimeType)
	filename := id + ext
	filePath := filepath.Join(a.imagesDir, filename)

	if err := os.WriteFile(filePath, raw, 0o644); err != nil {
		return ImageMeta{}, nil, err
	}

	// Generate 400px JPEG thumbnail (best-effort)
	if thumbBytes, err := makeThumbnailJPEG(raw, 400); err == nil {
		_ = os.WriteFile(filepath.Join(a.imagesDir, id+"_thumb.jpg"), thumbBytes, 0o644)
	}

	hasPayload := false
	if req.ApiPayload != nil {
		if pBytes, err := json.Marshal(req.ApiPayload); err == nil {
			_ = os.WriteFile(filepath.Join(a.imagesDir, id+"_payload.json"), pBytes, 0o644)
			hasPayload = true
		}
	}

	meta := ImageMeta{
		ID:         id,
		Filename:   filename,
		MimeType:   mimeType,
		Size:       int64(len(raw)),
		SubTab:     req.SubTab,
		Model:      req.Model,
		Prompt:     req.Prompt,
		Text:       req.Text,
		HasPayload: hasPayload,
		Timestamp:  time.Now().UnixMilli(),
	}

	imgMu.Lock()
	defer imgMu.Unlock()

	list := a.readImagesIndex()
	list = append([]ImageMeta{meta}, list...)

	pruned := 0
	var freedBytes int64
	var total int64
	for _, it := range list {
		total += it.Size
	}
	for total > maxStorageBytes && len(list) > 1 {
		oldest := list[len(list)-1]
		list = list[:len(list)-1]
		total -= oldest.Size
		freedBytes += oldest.Size
		pruned++
		_ = os.Remove(filepath.Join(a.imagesDir, oldest.Filename))
		_ = os.Remove(filepath.Join(a.imagesDir, oldest.ID+"_thumb.jpg"))
		_ = os.Remove(filepath.Join(a.imagesDir, oldest.ID+"_payload.json"))
	}

	if err := a.writeImagesIndex(list); err != nil {
		return meta, nil, err
	}

	var pruneResult map[string]any
	if pruned > 0 {
		pruneResult = map[string]any{"pruned": pruned, "freedBytes": freedBytes}
	}
	return meta, pruneResult, nil
}

func (a *App) handleSaveImage(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 100<<20)
	var req saveImageReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if req.Base64 == "" {
		writeErr(w, http.StatusBadRequest, "Missing base64 image data")
		return
	}
	meta, pruneResult, err := a.saveImageInternal(req)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"image":       meta,
		"id":          meta.ID,
		"pruneResult": pruneResult,
	})
}

func (a *App) handleListImages(w http.ResponseWriter, r *http.Request) {
	imgMu.Lock()
	list := a.readImagesIndex()
	imgMu.Unlock()
	sort.Slice(list, func(i, j int) bool { return list[i].Timestamp > list[j].Timestamp })
	writeJSON(w, http.StatusOK, list)
}

func (a *App) findImageMeta(id string) (ImageMeta, bool) {
	imgMu.Lock()
	defer imgMu.Unlock()
	for _, it := range a.readImagesIndex() {
		if it.ID == id {
			return it, true
		}
	}
	return ImageMeta{}, false
}

func (a *App) handleGetImageFile(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	meta, ok := a.findImageMeta(id)
	if !ok {
		writeErr(w, http.StatusNotFound, "Image not found")
		return
	}
	p := filepath.Join(a.imagesDir, meta.Filename)
	w.Header().Set("Content-Type", meta.MimeType)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, p)
}

func (a *App) handleGetImageThumb(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	thumbPath := filepath.Join(a.imagesDir, id+"_thumb.jpg")
	if _, err := os.Stat(thumbPath); err == nil {
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		http.ServeFile(w, r, thumbPath)
		return
	}
	a.handleGetImageFile(w, r)
}

func (a *App) handleGetImagePayload(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	p := filepath.Join(a.imagesDir, id+"_payload.json")
	data, err := os.ReadFile(p)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Payload not found")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(data)
}

func (a *App) handleDeleteImage(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	imgMu.Lock()
	defer imgMu.Unlock()

	list := a.readImagesIndex()
	var next []ImageMeta
	found := false
	for _, it := range list {
		if it.ID == id {
			found = true
			_ = os.Remove(filepath.Join(a.imagesDir, it.Filename))
			_ = os.Remove(filepath.Join(a.imagesDir, it.ID+"_thumb.jpg"))
			_ = os.Remove(filepath.Join(a.imagesDir, it.ID+"_payload.json"))
			continue
		}
		next = append(next, it)
	}
	if !found {
		writeErr(w, http.StatusNotFound, "Image not found")
		return
	}
	if next == nil {
		next = []ImageMeta{}
	}
	_ = a.writeImagesIndex(next)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (a *App) handleStorageStats(w http.ResponseWriter, r *http.Request) {
	imgMu.Lock()
	list := a.readImagesIndex()
	imgMu.Unlock()

	var totalBytes int64
	for _, it := range list {
		totalBytes += it.Size
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"totalBytes":  totalBytes,
		"usedBytes":   totalBytes,
		"maxBytes":    maxStorageBytes,
		"imageCount":  len(list),
		"percentUsed": float64(totalBytes) / float64(maxStorageBytes) * 100.0,
	})
}

func sanitizeID(s string) string {
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func stripDataURLPrefix(s string) string {
	if idx := strings.Index(s, ","); idx != -1 && strings.HasPrefix(s, "data:") {
		return s[idx+1:]
	}
	return strings.TrimSpace(s)
}

// Pure-Go bilinear thumbnail generator (zero CGo / external deps)
func makeThumbnailJPEG(raw []byte, maxDim int) ([]byte, error) {
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	bounds := img.Bounds()
	srcW := bounds.Dx()
	srcH := bounds.Dy()
	if srcW <= 0 || srcH <= 0 {
		return nil, os.ErrInvalid
	}

	dstW, dstH := srcW, srcH
	if srcW > maxDim || srcH > maxDim {
		if srcW >= srcH {
			dstW = maxDim
			dstH = max(1, srcH*maxDim/srcW)
		} else {
			dstH = maxDim
			dstW = max(1, srcW*maxDim/srcH)
		}
	}

	dst := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
	for y := 0; y < dstH; y++ {
		sy := float64(y)*float64(srcH)/float64(dstH) + float64(bounds.Min.Y)
		y0 := int(sy)
		y1 := min(y0+1, bounds.Max.Y-1)
		fy := sy - float64(y0)
		for x := 0; x < dstW; x++ {
			sx := float64(x)*float64(srcW)/float64(dstW) + float64(bounds.Min.X)
			x0 := int(sx)
			x1 := min(x0+1, bounds.Max.X-1)
			fx := sx - float64(x0)

			c00 := color.RGBAModel.Convert(img.At(x0, y0)).(color.RGBA)
			c10 := color.RGBAModel.Convert(img.At(x1, y0)).(color.RGBA)
			c01 := color.RGBAModel.Convert(img.At(x0, y1)).(color.RGBA)
			c11 := color.RGBAModel.Convert(img.At(x1, y1)).(color.RGBA)

			lerp := func(a, b, c, d uint8) uint8 {
				top := float64(a)*(1-fx) + float64(b)*fx
				bot := float64(c)*(1-fx) + float64(d)*fx
				return uint8(top*(1-fy) + bot*fy)
			}
			dst.SetRGBA(x, y, color.RGBA{
				R: lerp(c00.R, c10.R, c01.R, c11.R),
				G: lerp(c00.G, c10.G, c01.G, c11.G),
				B: lerp(c00.B, c10.B, c01.B, c11.B),
				A: 255,
			})
		}
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, dst, &jpeg.Options{Quality: 82}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// Keep png import registered for image.Decode
var _ = png.Decode
