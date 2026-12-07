package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type UsageEntry struct {
	ID               string  `json:"id"`
	Timestamp        string  `json:"timestamp"`
	FunctionName     string  `json:"functionName"`
	ModelId          string  `json:"modelId"`
	SubTab           string  `json:"subTab"`
	InputTokens      int     `json:"inputTokens"`
	OutputTokens     int     `json:"outputTokens"`
	EstimatedCostUSD float64 `json:"estimatedCostUSD"`
	DurationMs       int     `json:"durationMs"`
	Success          bool    `json:"success"`
	Error            *string `json:"error"`
}

var usageMu sync.Mutex

func (a *App) usagePath() string {
	return filepath.Join(a.dataDir, "usage.json")
}

func (a *App) readUsage() []UsageEntry {
	data, err := os.ReadFile(a.usagePath())
	if err != nil {
		return []UsageEntry{}
	}
	var list []UsageEntry
	if err := json.Unmarshal(data, &list); err != nil {
		return []UsageEntry{}
	}
	return list
}

func (a *App) appendUsage(entry UsageEntry) {
	if entry.ID == "" {
		entry.ID = randomID("use")
	}
	if entry.Timestamp == "" {
		entry.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}
	usageMu.Lock()
	defer usageMu.Unlock()
	list := a.readUsage()
	list = append([]UsageEntry{entry}, list...)
	if len(list) > 5000 {
		list = list[:5000]
	}
	if data, err := json.MarshalIndent(list, "", "  "); err == nil {
		_ = os.WriteFile(a.usagePath(), data, 0o644)
	}
}

func (a *App) handleUsageLog(w http.ResponseWriter, r *http.Request) {
	var entry UsageEntry
	if err := json.NewDecoder(r.Body).Decode(&entry); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid JSON")
		return
	}
	a.appendUsage(entry)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (a *App) handleUsageEntries(w http.ResponseWriter, r *http.Request) {
	usageMu.Lock()
	list := a.readUsage()
	usageMu.Unlock()
	writeJSON(w, http.StatusOK, list)
}

func (a *App) handleUsageClear(w http.ResponseWriter, r *http.Request) {
	usageMu.Lock()
	_ = os.WriteFile(a.usagePath(), []byte("[]"), 0o644)
	usageMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
