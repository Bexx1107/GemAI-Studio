package main

import (
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

//go:embed all:webdist
var embeddedWeb embed.FS

type App struct {
	dataDir     string
	imagesDir   string
	projectsDir string
	port        int
	publicMode  bool
	cfg         *StudioConfig
}

func main() {
	port := flag.Int("port", 3105, "Port to serve gemAI studio on")
	dataDir := flag.String("data", "./data", "Directory for storing images, projects, usage, and config")
	noOpen := flag.Bool("no-open", false, "Do not automatically open the browser")
	publicMode := flag.Bool("public", false, "Run in stateless public web mode (BYOK only; disables shared server disk storage)")
	flag.Parse()

	absData, err := filepath.Abs(*dataDir)
	if err != nil {
		log.Fatalf("Failed to resolve data directory: %v", err)
	}

	app := &App{
		dataDir:     absData,
		imagesDir:   filepath.Join(absData, "images"),
		projectsDir: filepath.Join(absData, "projects"),
		port:        *port,
		publicMode:  *publicMode,
	}

	if !app.publicMode {
		if err := os.MkdirAll(app.imagesDir, 0o755); err != nil {
			log.Fatalf("Failed to create images dir: %v", err)
		}
		if err := os.MkdirAll(app.projectsDir, 0o755); err != nil {
			log.Fatalf("Failed to create projects dir: %v", err)
		}
		app.cfg = app.loadOrInitConfig()
	} else {
		app.cfg = &StudioConfig{}
	}

	mux := http.NewServeMux()

	// Local studio identity & settings (single-user open source)
	mux.HandleFunc("GET /api/me", app.handleMe)

	// Usage, Image Gallery, and Stitcher Projects (disabled on shared disk in -public mode)
	if app.publicMode {
		emptyList := func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, http.StatusOK, []any{})
		}
		disabledWrite := func(w http.ResponseWriter, r *http.Request) {
			writeErr(w, http.StatusForbidden, "Server disk storage is disabled in public stateless mode")
		}
		mux.HandleFunc("GET /api/usage/entries", emptyList)
		mux.HandleFunc("POST /api/usage/log", disabledWrite)
		mux.HandleFunc("DELETE /api/usage/clear", disabledWrite)
		mux.HandleFunc("GET /api/images", emptyList)
		mux.HandleFunc("POST /api/images", disabledWrite)
		mux.HandleFunc("GET /api/storage/stats", func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, http.StatusOK, map[string]any{"totalBytes": 0, "usedBytes": 0, "maxBytes": 0, "imageCount": 0, "percentUsed": 0})
		})
		mux.HandleFunc("GET /api/projects", emptyList)
		mux.HandleFunc("POST /api/projects", disabledWrite)
	} else {
		// Usage & Costs
		mux.HandleFunc("POST /api/usage/log", app.handleUsageLog)
		mux.HandleFunc("GET /api/usage/entries", app.handleUsageEntries)
		mux.HandleFunc("DELETE /api/usage/clear", app.handleUsageClear)

		// Image Gallery & Storage
		mux.HandleFunc("POST /api/images", app.handleSaveImage)
		mux.HandleFunc("GET /api/images", app.handleListImages)
		mux.HandleFunc("GET /api/images/{id}/file", app.handleGetImageFile)
		mux.HandleFunc("GET /api/images/{id}/thumb", app.handleGetImageThumb)
		mux.HandleFunc("GET /api/images/{id}/payload", app.handleGetImagePayload)
		mux.HandleFunc("DELETE /api/images/{id}", app.handleDeleteImage)
		mux.HandleFunc("GET /api/storage/stats", app.handleStorageStats)

		// Stitcher Projects
		mux.HandleFunc("GET /api/projects", app.handleListProjects)
		mux.HandleFunc("POST /api/projects", app.handleCreateProject)
		mux.HandleFunc("POST /api/projects/import", app.handleImportProject)
		mux.HandleFunc("GET /api/projects/{id}", app.handleGetProject)
		mux.HandleFunc("PUT /api/projects/{id}", app.handleUpdateProject)
		mux.HandleFunc("DELETE /api/projects/{id}", app.handleDeleteProject)
		mux.HandleFunc("GET /api/projects/{id}/source", app.handleGetProjectSource)
		mux.HandleFunc("GET /api/projects/{id}/layer/{layerId}", app.handleGetProjectLayer)
		mux.HandleFunc("GET /api/projects/{id}/ref/{index}", app.handleGetProjectRef)
		mux.HandleFunc("POST /api/projects/{id}/layers/{layerId}/image", app.handleUploadLayerImage)
		mux.HandleFunc("GET /api/projects/{id}/thumb", app.handleGetProjectThumb)
		mux.HandleFunc("GET /api/projects/{id}/export", app.handleExportProject)

		mux.HandleFunc("GET /api/v1/gallery", app.requireBearer(app.handleV1Gallery))
		mux.HandleFunc("GET /api/v1/gallery/{id}", app.requireBearer(app.handleV1GalleryItem))
	}

	// MCP & REST API Config
	mux.HandleFunc("GET /api/mcp-config", app.handleGetMcpConfig)
	mux.HandleFunc("POST /api/mcp-config/rotate-token", app.handleRotateMcpToken)
	mux.HandleFunc("PUT /api/mcp-config/apikey", app.handleSaveMcpApiKey)
	mux.HandleFunc("GET /api/rest-api-skill", app.handleRestApiSkill)
	mux.HandleFunc("GET /mcp-proxy.mjs", app.handleMcpProxyScript)

	// External REST API v1 (Bearer token or BYOK AIzaSy...)
	mux.HandleFunc("POST /api/v1/generate", app.requireBearer(app.handleV1Generate))
	mux.HandleFunc("POST /api/v1/continue-scene", app.requireBearer(app.handleV1ContinueScene))

	// Streamable HTTP MCP Endpoint (Bearer token)
	mux.HandleFunc("POST /mcp", app.requireBearer(app.handleMCP))
	mux.HandleFunc("GET /mcp", app.requireBearer(app.handleMCPInfo))

	// Frontend SPA (serves ./dist on disk if present, else embedded webdist)
	mux.Handle("/", app.spaHandler())

	addr := fmt.Sprintf("127.0.0.1:%d", app.port)
	url := fmt.Sprintf("http://localhost:%d", app.port)

	srv := &http.Server{
		Addr:              addr,
		Handler:           corsMiddleware(mux),
		ReadHeaderTimeout: 30 * time.Second,
	}

	if app.publicMode {
		log.Printf("gemAI studio running in PUBLIC STATELESS mode at %s (BYOK only, zero server disk storage)", url)
	} else {
		log.Printf("gemAI studio running at %s (data: %s)", url, app.dataDir)
	}
	if !*noOpen && !app.publicMode {
		go func() {
			time.Sleep(350 * time.Millisecond)
			openBrowser(url)
		}()
	}

	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Server failed: %v", err)
	}
}

func (a *App) spaHandler() http.Handler {
	// Prefer ./dist on disk during development / rebuilds
	diskDist, _ := filepath.Abs("./dist")
	if info, err := os.Stat(filepath.Join(diskDist, "index.html")); err == nil && !info.IsDir() {
		return serveSPAFS(os.DirFS(diskDist))
	}
	sub, err := fs.Sub(embeddedWeb, "webdist")
	if err == nil {
		if _, err := fs.Stat(sub, "index.html"); err == nil {
			return serveSPAFS(sub)
		}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><html><body style="font-family:sans-serif;padding:40px;background:#060608;color:#f2f2f5">
<h2>gemAI studio Go backend is running</h2>
<p>Frontend build not found in <code>./dist</code> yet. Run <code>npm run dev</code> (port 5174) or <code>npm run build</code>.</p>
</body></html>`)
	})
}

func serveSPAFS(fsys fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(fsys))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := strings.TrimPrefix(filepath.ToSlash(filepath.Clean(r.URL.Path)), "/")
		if clean == "" || clean == "." {
			clean = "index.html"
		}
		if f, err := fsys.Open(clean); err == nil {
			_ = f.Close()
			fileServer.ServeHTTP(w, r)
			return
		}
		// Fallback to index.html for SPA routes
		data, err := fs.ReadFile(fsys, "index.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(data)
	})
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", r.Header.Get("Origin"))
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{"error": msg})
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}
