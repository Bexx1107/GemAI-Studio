package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type StudioConfig struct {
	McpToken string `json:"mcpToken"`
	ApiKey   string `json:"apiKey"`
}

var cfgMu sync.Mutex

func (a *App) configPath() string {
	return filepath.Join(a.dataDir, "config.json")
}

func generateToken() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return "gemai_" + hex.EncodeToString(b)
}

func (a *App) loadOrInitConfig() *StudioConfig {
	cfg := &StudioConfig{}
	if data, err := os.ReadFile(a.configPath()); err == nil {
		_ = json.Unmarshal(data, cfg)
	}
	changed := false
	if cfg.McpToken == "" {
		cfg.McpToken = generateToken()
		changed = true
	}
	if cfg.ApiKey == "" {
		if envKey := strings.TrimSpace(os.Getenv("GEMINI_API_KEY")); envKey != "" {
			cfg.ApiKey = envKey
		}
	}
	if changed {
		a.saveConfig(cfg)
	}
	return cfg
}

func (a *App) saveConfig(cfg *StudioConfig) {
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err == nil {
		_ = os.WriteFile(a.configPath(), data, 0o600)
	}
}

// isStrictLocalRequest returns true only for direct loopback requests (never via a public reverse proxy).
func isStrictLocalRequest(r *http.Request) bool {
	if r.Header.Get("X-Forwarded-For") != "" || r.Header.Get("X-Real-IP") != "" || r.Header.Get("CF-Connecting-IP") != "" {
		return false
	}
	host := r.RemoteAddr
	if idx := strings.LastIndex(host, ":"); idx != -1 {
		host = host[:idx]
	}
	host = strings.Trim(host, "[]")
	return host == "127.0.0.1" || host == "::1" || host == "localhost"
}

func (a *App) handleMe(w http.ResponseWriter, r *http.Request) {
	key := ""
	if isStrictLocalRequest(r) {
		cfgMu.Lock()
		key = a.cfg.ApiKey
		cfgMu.Unlock()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"username":     "local",
		"displayName":  "Local Studio",
		"role":         "local",
		"serverApiKey": key,
	})
}

func (a *App) handleGetMcpConfig(w http.ResponseWriter, r *http.Request) {
	if !isStrictLocalRequest(r) {
		writeJSON(w, http.StatusOK, map[string]any{
			"port":      a.port,
			"endpoint":  "/mcp",
			"token":     "YOUR_GEMINI_API_KEY",
			"hasApiKey": true,
			"hosted":    true,
		})
		return
	}
	cfgMu.Lock()
	defer cfgMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"port":      a.port,
		"endpoint":  "/mcp",
		"token":     a.cfg.McpToken,
		"hasApiKey": a.cfg.ApiKey != "" || os.Getenv("GEMINI_API_KEY") != "",
	})
}

func (a *App) handleRotateMcpToken(w http.ResponseWriter, r *http.Request) {
	if !isStrictLocalRequest(r) {
		writeErr(w, http.StatusForbidden, "Token rotation is only allowed on localhost")
		return
	}
	cfgMu.Lock()
	a.cfg.McpToken = generateToken()
	tok := a.cfg.McpToken
	a.saveConfig(a.cfg)
	cfgMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "token": tok})
}

func (a *App) handleSaveMcpApiKey(w http.ResponseWriter, r *http.Request) {
	if !isStrictLocalRequest(r) {
		writeErr(w, http.StatusForbidden, "Server-side API key storage is only allowed on localhost")
		return
	}
	var body struct {
		ApiKey string `json:"apiKey"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid JSON")
		return
	}
	cfgMu.Lock()
	a.cfg.ApiKey = strings.TrimSpace(body.ApiKey)
	a.saveConfig(a.cfg)
	cfgMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "hasApiKey": a.cfg.ApiKey != ""})
}

func (a *App) resolveCallerApiKey(r *http.Request) (apiKey string, isBYOK bool, ok bool) {
	auth := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	hdrKey := strings.TrimSpace(r.Header.Get("X-Gemini-Api-Key"))
	tok := hdrKey
	if tok == "" {
		tok = auth
	}
	// BYOK: caller passes their own Gemini API key directly (safe on public VPS)
	if strings.HasPrefix(tok, "AIzaSy") && len(tok) >= 20 {
		return tok, true, true
	}
	cfgMu.Lock()
	expected := a.cfg.McpToken
	serverKey := a.cfg.ApiKey
	cfgMu.Unlock()
	if serverKey == "" {
		serverKey = strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
	}
	if tok != "" && tok == expected {
		return serverKey, false, true
	}
	return "", false, false
}

func (a *App) requireBearer(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if _, _, ok := a.resolveCallerApiKey(r); !ok {
			writeErr(w, http.StatusUnauthorized, "Pass your Gemini API key (AIzaSy...) or server Bearer token in Authorization: Bearer <token>")
			return
		}
		next(w, r)
	}
}

func (a *App) handleRestApiSkill(w http.ResponseWriter, r *http.Request) {
	tok := "YOUR_GEMINI_API_KEY"
	host := fmt.Sprintf("https://%s", r.Host)
	if isStrictLocalRequest(r) {
		cfgMu.Lock()
		tok = a.cfg.McpToken
		cfgMu.Unlock()
		host = fmt.Sprintf("http://localhost:%d", a.port)
	}
	md := fmt.Sprintf(`---
name: gemai-studio
description: Local gemAI studio REST API & MCP integration for generating and browsing AI images.
---

# gemAI studio REST API

- **Base URL:** %s
- **Auth Header:** `+"`Authorization: Bearer %s`"+`

## Endpoints
- `+"`POST /api/v1/generate`"+` — Generate an image (`+"`{ prompt, model, aspectRatio, resolution }`"+`)
- `+"`POST /api/v1/continue-scene`"+` — Continue a scene from a base64 source image (`+"`{ prompt, sourceBase64, sourceMimeType, model, aspectRatio }`"+`)
- `+"`GET /api/v1/gallery`"+` — List saved gallery images
- `+"`GET /api/v1/gallery/:id`"+` — Fetch full image metadata + file URL
- `+"`POST /mcp`"+` — Streamable HTTP MCP JSON-RPC 2.0 endpoint
`, host, tok)

	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="SKILL.md"`)
	_, _ = w.Write([]byte(md))
}

func (a *App) handleMcpProxyScript(w http.ResponseWriter, r *http.Request) {
	script := `#!/usr/bin/env node
// Minimal stdio -> Streamable HTTP MCP bridge for gemAI studio
import readline from 'node:readline';

const url = process.env.GEMAI_STUDIO_URL || 'http://localhost:3105/mcp';
const token = process.env.GEMAI_STUDIO_TOKEN || '';

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: line,
    });
    const text = await res.text();
    if (text.trim()) process.stdout.write(text.trim() + '\n');
  } catch (err) {
    process.stderr.write(String(err) + '\n');
  }
});
`
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	_, _ = w.Write([]byte(script))
}

// ── Gemini REST helper for /api/v1/* and /mcp ─────────────────────────────

func resolveModelID(model string) string {
	switch strings.ToLower(strings.TrimSpace(model)) {
	case "", "banana21", "banana2":
		return "gemini-nano-banana-2.1"
	case "banana3", "3", "gemini-nano-banana-3":
		return "gemini-nano-banana-3"
	case "standard", "fast":
		return "gemini-2.5-flash-image"
	case "banana2lite", "lite":
		return "gemini-3.1-flash-lite-image"
	case "pro":
		return "gemini-3-pro-image"
	default:
		return model
	}
}

type geminiGenResult struct {
	Base64   string
	MimeType string
	Text     string
}

type geminiGenOpts struct {
	Prompt        string
	Model         string
	AspectRatio   string
	Resolution    string
	ThinkingLevel string
	OutputMode    string // standard | transparent | svg | layers | upscale
	SourceBase64  string
	SourceMime    string
}

func normalizeThinkingEnum(level string) string {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "low", "minimal":
		return "MINIMAL"
	case "medium":
		return "MEDIUM"
	case "high":
		return "HIGH"
	default:
		return ""
	}
}

func (a *App) callGeminiImageWithKey(apiKey, prompt, model, aspectRatio, resolution, sourceBase64, sourceMime string) (*geminiGenResult, error) {
	return a.callGeminiImageWithOpts(apiKey, geminiGenOpts{
		Prompt:       prompt,
		Model:        model,
		AspectRatio:  aspectRatio,
		Resolution:   resolution,
		SourceBase64: sourceBase64,
		SourceMime:   sourceMime,
	})
}

func (a *App) callGeminiInteractions(apiKey string, opts geminiGenOpts) (*geminiGenResult, error) {
	input := []map[string]any{}
	if opts.SourceBase64 != "" {
		mime := opts.SourceMime
		if mime == "" {
			mime = "image/png"
		}
		input = append(input, map[string]any{
			"type":      "image",
			"mime_type": mime,
			"data":      stripDataURLPrefix(opts.SourceBase64),
		})
	}
	if opts.Prompt != "" {
		text := opts.Prompt
		if opts.OutputMode == "layers" {
			lower := strings.ToLower(text)
			if !strings.Contains(lower, "layer") && !strings.Contains(lower, "aov") && !strings.Contains(lower, "normal map") && !strings.Contains(lower, "albedo") {
				text += "\nDecompose into separate full-canvas RGBA layers (Layer 0 clean background, Layers 1..N transparent cutouts)."
			}
		}
		input = append(input, map[string]any{"type": "text", "text": text})
	}

	genCfg := map[string]any{}
	if tl := normalizeThinkingEnum(opts.ThinkingLevel); tl != "" {
		genCfg["thinking_level"] = strings.ToLower(tl)
	}
	if opts.OutputMode == "svg" {
		genCfg["image_config"] = map[string]any{"task": "svg_layering"}
	} else if opts.OutputMode == "upscale" {
		genCfg["image_config"] = map[string]any{"task": "upscale"}
	}

	respFmt := map[string]any{"type": "image"}
	if opts.AspectRatio != "" && opts.AspectRatio != "auto" {
		respFmt["aspect_ratio"] = opts.AspectRatio
	}
	if opts.Resolution != "" && opts.Resolution != "auto" {
		respFmt["image_size"] = strings.ToUpper(opts.Resolution)
	}
	if opts.OutputMode == "transparent" {
		respFmt["background"] = "transparent"
		respFmt["mime_type"] = "image/png"
	} else if opts.OutputMode == "layers" {
		respFmt["mime_type"] = "image/png"
	}

	payload := map[string]any{
		"model":           "gemini-nano-banana-3",
		"input":           input,
		"response_format": respFmt,
	}
	if len(genCfg) > 0 {
		payload["generation_config"] = genCfg
	}
	if opts.OutputMode == "svg" || opts.OutputMode == "layers" {
		payload["response_modalities"] = []string{"text", "image"}
	}

	bodyBytes, _ := json.Marshal(payload)
	req, err := http.NewRequest(http.MethodPost, "https://generativelanguage.googleapis.com/v1beta/interactions", bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", apiKey)

	client := &http.Client{Timeout: 240 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("Gemini Interactions API HTTP %d: %s", resp.StatusCode, string(respBytes))
	}

	var parsed struct {
		OutputImage *struct {
			Data     string `json:"data"`
			MimeType string `json:"mime_type"`
		} `json:"output_image"`
		Steps []struct {
			Type        string `json:"type"`
			OutputImage *struct {
				Data     string `json:"data"`
				MimeType string `json:"mime_type"`
			} `json:"output_image"`
			Content []struct {
				Type     string `json:"type"`
				Text     string `json:"text"`
				Data     string `json:"data"`
				MimeType string `json:"mime_type"`
			} `json:"content"`
		} `json:"steps"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return nil, err
	}

	out := &geminiGenResult{}
	if parsed.OutputImage != nil && parsed.OutputImage.Data != "" {
		out.Base64 = parsed.OutputImage.Data
		out.MimeType = parsed.OutputImage.MimeType
		if out.MimeType == "" {
			out.MimeType = "image/png"
		}
	}
	for _, s := range parsed.Steps {
		for _, c := range s.Content {
			if c.Type == "text" && c.Text != "" {
				out.Text += c.Text
			}
			if (c.Type == "image" || c.Type == "svg") && c.Data != "" {
				// Prefer SVG when svg mode was explicitly requested
				if opts.OutputMode == "svg" && strings.Contains(c.MimeType, "svg") {
					out.Base64 = c.Data
					out.MimeType = "image/svg+xml"
				} else if out.Base64 == "" {
					out.Base64 = c.Data
					out.MimeType = c.MimeType
					if out.MimeType == "" {
						out.MimeType = "image/png"
					}
				}
			}
		}
	}
	if out.Base64 == "" {
		return nil, fmt.Errorf("Interactions API did not return an image (text: %s)", out.Text)
	}
	return out, nil
}

func (a *App) callGeminiImageWithOpts(apiKey string, opts geminiGenOpts) (*geminiGenResult, error) {
	if apiKey == "" {
		return nil, fmt.Errorf("Gemini API key is not configured (pass Authorization: Bearer AIzaSy...)")
	}

	modelID := resolveModelID(opts.Model)
	mode := strings.ToLower(strings.TrimSpace(opts.OutputMode))
	if modelID == "gemini-nano-banana-3" && mode != "" && mode != "standard" {
		opts.OutputMode = mode
		return a.callGeminiInteractions(apiKey, opts)
	}

	parts := []map[string]any{}
	if opts.SourceBase64 != "" {
		sourceMime := opts.SourceMime
		if sourceMime == "" {
			sourceMime = "image/png"
		}
		parts = append(parts, map[string]any{
			"inlineData": map[string]any{
				"mimeType": sourceMime,
				"data":     stripDataURLPrefix(opts.SourceBase64),
			},
		})
	}
	parts = append(parts, map[string]any{"text": opts.Prompt})

	genCfg := map[string]any{
		"responseModalities": []string{"TEXT", "IMAGE"},
	}
	if (modelID == "gemini-nano-banana-2.1" || modelID == "gemini-nano-banana-3") && opts.ThinkingLevel != "" {
		if tl := normalizeThinkingEnum(opts.ThinkingLevel); tl != "" {
			genCfg["thinkingConfig"] = map[string]any{"thinkingLevel": tl}
		}
	}
	imgCfg := map[string]any{}
	if opts.AspectRatio != "" && opts.AspectRatio != "auto" {
		imgCfg["aspectRatio"] = opts.AspectRatio
	}
	if opts.Resolution != "" && opts.Resolution != "auto" &&
		modelID != "gemini-2.5-flash-image" && modelID != "gemini-3.1-flash-lite-image" {
		imgCfg["imageSize"] = strings.ToUpper(opts.Resolution)
	}
	if len(imgCfg) > 0 {
		genCfg["imageConfig"] = imgCfg
	}

	payload := map[string]any{
		"contents":         []map[string]any{{"role": "user", "parts": parts}},
		"generationConfig": genCfg,
	}

	bodyBytes, _ := json.Marshal(payload)
	endpoint := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", modelID, apiKey)
	req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 180 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("Gemini API HTTP %d: %s", resp.StatusCode, string(respBytes))
	}

	var parsed struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text       string `json:"text"`
					InlineData *struct {
						MimeType string `json:"mimeType"`
						Data     string `json:"data"`
					} `json:"inlineData"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return nil, err
	}

	out := &geminiGenResult{}
	for _, c := range parsed.Candidates {
		for _, p := range c.Content.Parts {
			if p.Text != "" {
				out.Text += p.Text
			}
			if p.InlineData != nil && p.InlineData.Data != "" {
				out.Base64 = p.InlineData.Data
				out.MimeType = p.InlineData.MimeType
			}
		}
	}
	if out.Base64 == "" {
		return nil, fmt.Errorf("Model did not return an image (text: %s)", out.Text)
	}
	return out, nil
}

func (a *App) handleV1Generate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Prompt        string `json:"prompt"`
		Model         string `json:"model"`
		AspectRatio   string `json:"aspectRatio"`
		Resolution    string `json:"resolution"`
		ThinkingLevel string `json:"thinkingLevel"`
		OutputMode    string `json:"outputMode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Prompt) == "" {
		writeErr(w, http.StatusBadRequest, "Missing prompt")
		return
	}
	apiKey, isBYOK, _ := a.resolveCallerApiKey(r)
	start := time.Now()
	res, err := a.callGeminiImageWithOpts(apiKey, geminiGenOpts{
		Prompt:        body.Prompt,
		Model:         body.Model,
		AspectRatio:   body.AspectRatio,
		Resolution:    body.Resolution,
		ThinkingLevel: body.ThinkingLevel,
		OutputMode:    body.OutputMode,
	})
	if err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	if isBYOK {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":       true,
			"model":    resolveModelID(body.Model),
			"mimeType": res.MimeType,
			"base64":   res.Base64,
			"dataUrl":  fmt.Sprintf("data:%s;base64,%s", res.MimeType, res.Base64),
			"text":     res.Text,
		})
		return
	}
	meta, _, _ := a.saveImageInternal(saveImageReq{
		Base64:   res.Base64,
		MimeType: res.MimeType,
		SubTab:   "generation",
		Model:    resolveModelID(body.Model),
		Prompt:   body.Prompt,
		Text:     res.Text,
	})
	a.appendUsage(UsageEntry{
		FunctionName: "generateImage",
		ModelId:      resolveModelID(body.Model),
		SubTab:       "api",
		DurationMs:   int(time.Since(start).Milliseconds()),
		Success:      true,
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"id":       meta.ID,
		"imageUrl": fmt.Sprintf("/api/images/%s/file", meta.ID),
		"mimeType": res.MimeType,
		"text":     res.Text,
	})
}

func (a *App) handleV1ContinueScene(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Prompt         string `json:"prompt"`
		SourceBase64   string `json:"sourceBase64"`
		SourceMimeType string `json:"sourceMimeType"`
		Model          string `json:"model"`
		AspectRatio    string `json:"aspectRatio"`
		Resolution     string `json:"resolution"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.SourceBase64 == "" {
		writeErr(w, http.StatusBadRequest, "Missing sourceBase64 or prompt")
		return
	}
	apiKey, isBYOK, _ := a.resolveCallerApiKey(r)
	res, err := a.callGeminiImageWithKey(apiKey, body.Prompt, body.Model, body.AspectRatio, body.Resolution, body.SourceBase64, body.SourceMimeType)
	if err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	if isBYOK {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":       true,
			"model":    resolveModelID(body.Model),
			"mimeType": res.MimeType,
			"base64":   res.Base64,
			"dataUrl":  fmt.Sprintf("data:%s;base64,%s", res.MimeType, res.Base64),
			"text":     res.Text,
		})
		return
	}
	meta, _, _ := a.saveImageInternal(saveImageReq{
		Base64:   res.Base64,
		MimeType: res.MimeType,
		SubTab:   "continue",
		Model:    resolveModelID(body.Model),
		Prompt:   body.Prompt,
		Text:     res.Text,
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"id":       meta.ID,
		"imageUrl": fmt.Sprintf("/api/images/%s/file", meta.ID),
		"mimeType": res.MimeType,
		"text":     res.Text,
	})
}

func (a *App) handleV1Gallery(w http.ResponseWriter, r *http.Request) {
	a.handleListImages(w, r)
}

func (a *App) handleV1GalleryItem(w http.ResponseWriter, r *http.Request) {
	id := sanitizeID(r.PathValue("id"))
	meta, ok := a.findImageMeta(id)
	if !ok {
		writeErr(w, http.StatusNotFound, "Image not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"image":    meta,
		"imageUrl": fmt.Sprintf("/api/images/%s/file", meta.ID),
		"thumbUrl": fmt.Sprintf("/api/images/%s/thumb", meta.ID),
	})
}

// ── Streamable HTTP MCP JSON-RPC 2.0 ───────────────────────────────────────

func (a *App) handleMCPInfo(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"name":     "gemai-studio",
		"protocol": "mcp-streamable-http",
		"status":   "ok",
	})
}

func (a *App) handleMCP(w http.ResponseWriter, r *http.Request) {
	var rpc struct {
		JSONRPC string          `json:"jsonrpc"`
		ID      any             `json:"id"`
		Method  string          `json:"method"`
		Params  json.RawMessage `json:"params"`
	}
	if err := json.NewDecoder(r.Body).Decode(&rpc); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"jsonrpc": "2.0",
			"id":      nil,
			"error":   map[string]any{"code": -32700, "message": "Parse error"},
		})
		return
	}

	reply := func(result any) {
		writeJSON(w, http.StatusOK, map[string]any{
			"jsonrpc": "2.0",
			"id":      rpc.ID,
			"result":  result,
		})
	}

	switch rpc.Method {
	case "initialize":
		reply(map[string]any{
			"protocolVersion": "2024-11-05",
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "gemai-studio", "version": "1.0.0"},
		})
	case "notifications/initialized":
		w.WriteHeader(http.StatusNoContent)
	case "tools/list":
		tools := []map[string]any{
			{
				"name":        "gemai_generate_image",
				"description": "Generate an image with Gemini via gemAI studio.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"prompt":        map[string]any{"type": "string"},
						"model":         map[string]any{"type": "string", "default": "banana3"},
						"aspectRatio":   map[string]any{"type": "string", "default": "16:9"},
						"resolution":    map[string]any{"type": "string", "default": "2K"},
						"thinkingLevel": map[string]any{"type": "string", "enum": []string{"minimal", "medium", "high"}},
						"outputMode":    map[string]any{"type": "string", "enum": []string{"standard", "transparent", "svg", "layers"}, "default": "standard"},
					},
					"required": []string{"prompt"},
				},
			},
		}
		if !a.publicMode {
			tools = append(tools, map[string]any{
				"name":        "gemai_list_gallery",
				"description": "List recent images saved in gemAI studio History.",
				"inputSchema": map[string]any{"type": "object", "properties": map[string]any{}},
			})
		}
		reply(map[string]any{"tools": tools})
	case "tools/call":
		var p struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		_ = json.Unmarshal(rpc.Params, &p)
		switch p.Name {
		case "gemai_generate_image":
			prompt, _ := p.Arguments["prompt"].(string)
			model, _ := p.Arguments["model"].(string)
			ar, _ := p.Arguments["aspectRatio"].(string)
			resOpt, _ := p.Arguments["resolution"].(string)
			thinkOpt, _ := p.Arguments["thinkingLevel"].(string)
			outMode, _ := p.Arguments["outputMode"].(string)
			apiKey, isBYOK, _ := a.resolveCallerApiKey(r)
			res, err := a.callGeminiImageWithOpts(apiKey, geminiGenOpts{
				Prompt:        prompt,
				Model:         model,
				AspectRatio:   ar,
				Resolution:    resOpt,
				ThinkingLevel: thinkOpt,
				OutputMode:    outMode,
			})
			if err != nil {
				reply(map[string]any{
					"isError": true,
					"content": []map[string]any{{"type": "text", "text": err.Error()}},
				})
				return
			}
			if isBYOK {
				reply(map[string]any{
					"content": []map[string]any{
						{"type": "image", "data": res.Base64, "mimeType": res.MimeType},
						{"type": "text", "text": fmt.Sprintf("Generated %s image via gemAI studio", resolveModelID(model))},
					},
				})
				return
			}
			meta, _, _ := a.saveImageInternal(saveImageReq{
				Base64: res.Base64, MimeType: res.MimeType, SubTab: "generation",
				Model: resolveModelID(model), Prompt: prompt, Text: res.Text,
			})
			reply(map[string]any{
				"content": []map[string]any{
					{"type": "text", "text": fmt.Sprintf("Generated image %s (http://localhost:%d/api/images/%s/file)", meta.ID, a.port, meta.ID)},
				},
			})
		case "gemai_list_gallery":
			if a.publicMode {
				reply(map[string]any{
					"isError": true,
					"content": []map[string]any{{"type": "text", "text": "Gallery storage is disabled in public stateless mode."}},
				})
				return
			}
			imgMu.Lock()
			list := a.readImagesIndex()
			imgMu.Unlock()
			b, _ := json.MarshalIndent(list, "", "  ")
			reply(map[string]any{
				"content": []map[string]any{{"type": "text", "text": string(b)}},
			})
		default:
			writeJSON(w, http.StatusOK, map[string]any{
				"jsonrpc": "2.0",
				"id":      rpc.ID,
				"error":   map[string]any{"code": -32601, "message": "Unknown tool: " + p.Name},
			})
		}
	default:
		writeJSON(w, http.StatusOK, map[string]any{
			"jsonrpc": "2.0",
			"id":      rpc.ID,
			"error":   map[string]any{"code": -32601, "message": "Method not found: " + rpc.Method},
		})
	}
}
