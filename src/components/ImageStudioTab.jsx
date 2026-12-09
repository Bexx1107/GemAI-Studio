import { useState, useCallback, useEffect, lazy, Suspense } from 'react';
import { saveImage } from '../lib/api';
import { Toast } from './Shared';
import GenerationSubTab from './studio/GenerationSubTab';

const ContinueSceneSubTab = lazy(() => import('./studio/ContinueSceneSubTab'));
const RestyleSubTab = lazy(() => import('./studio/RestyleSubTab'));
const CharacterBuilderSubTab = lazy(() => import('./studio/CharacterBuilderSubTab'));
const StitcherSubTab = lazy(() => import('./studio/StitcherSubTab'));
const StageSubTab = lazy(() => import('./studio/StageSubTab'));
const RelightSubTab = lazy(() => import('./studio/RelightSubTab'));
const HistorySubTab = lazy(() => import('./studio/HistorySubTab'));

const IS_LOCAL_HOST =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

export default function ImageStudioTab({
  apiKey,
  activeSubTab = 'generation',
  setActiveSubTab,
}) {
  const [visited, setVisited] = useState(() => new Set([activeSubTab || 'generation']));
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [continueSceneSource, setContinueSceneSource] = useState(null);
  const [stitcherProjectId, setStitcherProjectId] = useState(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    if (activeSubTab) {
      setVisited((prev) => (prev.has(activeSubTab) ? prev : new Set(prev).add(activeSubTab)));
    }
  }, [activeSubTab]);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setToastVisible(true);
  }, []);

  useEffect(() => {
    if (!toastVisible) return;
    const t = setTimeout(() => setToastVisible(false), 2600);
    return () => clearTimeout(t);
  }, [toastVisible]);

  const addToHistory = useCallback(async (entry) => {
    if (!IS_LOCAL_HOST || !entry.result?.image) return;
    try {
      const result = await saveImage({
        base64: entry.result.image.base64,
        mimeType: entry.result.image.mimeType,
        subTab: entry.subTab,
        model: entry.model,
        prompt: entry.prompt,
        text: entry.result.text || '',
        apiPayload: entry.result.apiPayload || null,
      });
      setHistoryRefresh((p) => p + 1);
      if (result.pruneResult?.pruned > 0) {
        const freedMB = Math.round(result.pruneResult.freedBytes / (1024 * 1024));
        showToast(`History exceeded 20GB — ${result.pruneResult.pruned} oldest image(s) removed (${freedMB}MB freed)`);
      }
    } catch (e) {
      console.warn('Failed to save image to backend:', e);
    }
  }, [showToast]);

  const handleSendToContinueScene = useCallback((image) => {
    setContinueSceneSource(image);
    setActiveSubTab?.('continue');
    showToast('Image sent to Continue Scene');
  }, [setActiveSubTab, showToast]);

  const handleLoadStitcherProject = useCallback((projectId) => {
    setStitcherProjectId(projectId);
    setActiveSubTab?.('stitcher');
    showToast('Loading project in Stitcher...');
  }, [setActiveSubTab, showToast]);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-transparent relative">
      <Toast message={toastMsg} visible={toastVisible} onHide={() => setToastVisible(false)} />

      <div className="flex-1 flex flex-col min-h-0 relative z-0">
        {visited.has('generation') && (
          <div className={activeSubTab === 'generation' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <GenerationSubTab
              apiKey={apiKey}
              onHistoryAdd={addToHistory}
              onSendToContinueScene={handleSendToContinueScene}
            />
          </div>
        )}
        {visited.has('continue') && (
          <div className={activeSubTab === 'continue' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <ContinueSceneSubTab
                apiKey={apiKey}
                onHistoryAdd={addToHistory}
                injectedSourceImage={continueSceneSource}
                onConsumeInjected={() => setContinueSceneSource(null)}
              />
            </Suspense>
          </div>
        )}
        {visited.has('restyle') && (
          <div className={activeSubTab === 'restyle' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <RestyleSubTab
                apiKey={apiKey}
                onHistoryAdd={addToHistory}
                onSendToContinueScene={handleSendToContinueScene}
              />
            </Suspense>
          </div>
        )}
        {visited.has('character') && (
          <div className={activeSubTab === 'character' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <CharacterBuilderSubTab apiKey={apiKey} onHistoryAdd={addToHistory} />
            </Suspense>
          </div>
        )}
        {visited.has('stitcher') && (
          <div className={activeSubTab === 'stitcher' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <StitcherSubTab
                apiKey={apiKey}
                onHistoryAdd={addToHistory}
                loadProjectId={stitcherProjectId}
                onProjectLoaded={() => setStitcherProjectId(null)}
              />
            </Suspense>
          </div>
        )}
        {visited.has('stage') && (
          <div className={activeSubTab === 'stage' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <StageSubTab apiKey={apiKey} onHistoryAdd={addToHistory} />
            </Suspense>
          </div>
        )}
        {visited.has('relight') && (
          <div className={activeSubTab === 'relight' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <RelightSubTab apiKey={apiKey} onHistoryAdd={addToHistory} />
            </Suspense>
          </div>
        )}
        {visited.has('history') && (
          <div className={activeSubTab === 'history' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
            <Suspense fallback={null}>
              <HistorySubTab
                refreshKey={historyRefresh}
                isActive={activeSubTab === 'history'}
                onLoadStitcherProject={handleLoadStitcherProject}
              />
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
}
