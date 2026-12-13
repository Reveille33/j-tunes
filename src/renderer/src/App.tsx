import { useCallback, useEffect, useRef, useState } from 'react'
import { TitleBar } from './components/layout/TitleBar'
import { Sidebar } from './components/layout/Sidebar'
import { RightDrawer } from './components/layout/RightDrawer'
import { ContextMenu } from './components/ContextMenu'
import { ConfirmDialog } from './components/ConfirmDialog'
import { FilterPanel } from './components/episodes/FilterPanel'
import { EpisodeList } from './components/episodes/EpisodeList'
import { BulkActionsBar } from './components/episodes/BulkActionsBar'
import { PlayerBar } from './components/player/PlayerBar'
import { AddPodcastDialog } from './components/podcasts/AddPodcastDialog'
import { UnsubscribeDialog } from './components/podcasts/UnsubscribeDialog'
import { ImportWizard } from './components/podcasts/ImportWizard'
import { PodcastDetail } from './components/podcasts/PodcastDetail'
import { SettingsDialog } from './components/settings/SettingsDialog'
import { StatsDialog } from './components/stats/StatsDialog'
import { StorageDialog } from './components/storage/StorageDialog'
import { ContinueListening } from './components/episodes/ContinueListening'
import { OpmlImportDialog } from './components/podcasts/OpmlImportDialog'
import { ItunesImportDialog } from './components/podcasts/ItunesImportDialog'
import { CommandPalette } from './components/CommandPalette'
import { ShortcutsDialog } from './components/ShortcutsDialog'
import { NewPlaylistDialog } from './components/playlists/NewPlaylistDialog'
import { PlaylistView } from './components/playlists/PlaylistView'
import { commitPlaylistAdd } from './playlistActions'
import { useUiStore } from './state/uiStore'
import { canPersistSetting } from '@shared/settingsPersist'
import { yearForShow } from '@shared/yearFilter'
import { usePodcastStore } from './state/podcastStore'
import { useEpisodeStore } from './state/episodeStore'
import { usePlayerStore } from './state/playerStore'
import { useQueueStore } from './state/queueStore'
import { useDownloadStore } from './state/downloadStore'
import { usePlaylistStore } from './state/playlistStore'
import { useEpisodes } from './hooks/useEpisodes'
import { usePlayer } from './hooks/usePlayer'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import type { Episode, MenuAction, Theme } from '@shared/types'

const MIN_SIDEBAR_WIDTH = 200
const MAX_SIDEBAR_WIDTH = 420

export function App(): React.JSX.Element {
  // The audio element is held in state so the player hook can attach its
  // event listeners once the element is mounted.
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)

  const theme = useUiStore((s) => s.theme)
  const descriptionsVisible = useUiStore((s) => s.descriptionsVisible)
  const isAddPodcastOpen = useUiStore((s) => s.isAddPodcastOpen)
  const setAddPodcastOpen = useUiStore((s) => s.setAddPodcastOpen)
  const isImportOpen = useUiStore((s) => s.isImportOpen)
  const setImportOpen = useUiStore((s) => s.setImportOpen)
  const isSettingsOpen = useUiStore((s) => s.isSettingsOpen)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)
  const isStatsOpen = useUiStore((s) => s.isStatsOpen)
  const setStatsOpen = useUiStore((s) => s.setStatsOpen)
  const isStorageOpen = useUiStore((s) => s.isStorageOpen)
  const setStorageOpen = useUiStore((s) => s.setStorageOpen)
  const isOpmlImportOpen = useUiStore((s) => s.isOpmlImportOpen)
  const setOpmlImportOpen = useUiStore((s) => s.setOpmlImportOpen)
  const isItunesImportOpen = useUiStore((s) => s.isItunesImportOpen)
  const setItunesImportOpen = useUiStore((s) => s.setItunesImportOpen)
  const isPaletteOpen = useUiStore((s) => s.isPaletteOpen)
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen)
  const isShortcutsOpen = useUiStore((s) => s.isShortcutsOpen)
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen)
  const selectedEpisodeIds = useUiStore((s) => s.selectedEpisodeIds)
  const clearSelection = useUiStore((s) => s.clearSelection)
  const setSelection = useUiStore((s) => s.setSelection)
  const selectedPodcastId = useUiStore((s) => s.selectedPodcastId)
  const selectedPlaylistId = useUiStore((s) => s.selectedPlaylistId)
  const toast = useUiStore((s) => s.toast)
  const hideToast = useUiStore((s) => s.hideToast)
  const showToast = useUiStore((s) => s.showToast)
  const descriptionsFull = useUiStore((s) => s.descriptionsFull)
  const podcasts = usePodcastStore((s) => s.podcasts)
  const setPodcasts = usePodcastStore((s) => s.setPodcasts)
  const setYears = usePodcastStore((s) => s.setYears)

  const loadQueue = useQueueStore((s) => s.load)
  const loadPlaylists = usePlaylistStore((s) => s.load)
  const addManyToQueue = useQueueStore((s) => s.addMany)

  const [unsubscribeId, setUnsubscribeId] = useState<number | null>(null)
  const [newPlaylistIds, setNewPlaylistIds] = useState<number[] | null>(null)
  const [checking, setChecking] = useState(false)
  const checkingRef = useRef(false)
  checkingRef.current = checking
  const [updateStatus, setUpdateStatus] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [pendingDeleteEpisode, setPendingDeleteEpisode] = useState<Episode | null>(null)
  const [pendingBulkDeleteIds, setPendingBulkDeleteIds] = useState<number[] | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [droppedImportPaths, setDroppedImportPaths] = useState<string[] | undefined>(undefined)
  const [isDraggingFiles, setIsDraggingFiles] = useState(false)
  const dragDepthRef = useRef(0)

  const { refresh, loadMore } = useEpisodes()
  const settingsHydrated = useRef(false)

  // A ref lets stable callbacks drive the player without a circular dependency.
  const playerRef = useRef<ReturnType<typeof usePlayer> | null>(null)

  /** Marks the finished episode played, then continues playback. */
  const handleEnded = useCallback(
    async (episodeId: number) => {
      try {
        await window.api.setPlayed(episodeId, true)
        useEpisodeStore.getState().patchEpisode(episodeId, { played: true, playPosition: 0 })

        const next = await window.api.autoAdvance(episodeId)
        void loadQueue()
        if (next) await playerRef.current?.playEpisode(next)
      } catch {
        // End of the queue and nothing unplayed left to continue with.
      }
    },
    [loadQueue]
  )

  const player = usePlayer(audio, { onEnded: handleEnded })
  playerRef.current = player

  const applyYears = useCallback(
    (podcastId: number | null, years: number[]) => {
      if (useUiStore.getState().selectedPodcastId !== podcastId) return
      setYears(years)
      const selected = useUiStore.getState().year
      const next = yearForShow(selected, years)
      if (next !== selected) useUiStore.getState().setYear(next)
    },
    [setYears]
  )

  /** Reloads podcasts and the years for the view that is open. */
  const loadLibrary = useCallback(async () => {
    const podcastId = useUiStore.getState().selectedPodcastId
    try {
      const [loadedPodcasts, years] = await Promise.all([
        window.api.listPodcasts(true),
        window.api.listYears(podcastId)
      ])
      setPodcasts(loadedPodcasts)
      applyYears(podcastId, years)
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }, [applyYears, setPodcasts, showToast])

  // A single show only offers years that show actually has. All episodes
  // keeps the library-wide list. A year the show does not have falls back
  // to All years.
  useEffect(() => {
    let cancelled = false
    void window.api
      .listYears(selectedPodcastId)
      .then((years) => {
        if (!cancelled) applyYears(selectedPodcastId, years)
      })
      .catch((error: Error) => {
        if (!cancelled) showToast(error.message, 'error')
      })
    return () => {
      cancelled = true
    }
  }, [applyYears, selectedPodcastId, showToast])

  // Load settings, active downloads, and library on startup (never writing defaults back).
  useEffect(() => {
    void (async () => {
      try {
        const settings = await window.api.getSettings()
        const clampedSidebar = Math.max(
          MIN_SIDEBAR_WIDTH,
          Math.min(MAX_SIDEBAR_WIDTH, Math.round(settings.sidebarWidth || 260))
        )
        settingsHydrated.current = true
        useUiStore.setState({
          theme: settings.theme,
          descriptionsVisible: settings.globalDescriptionsVisible,
          descriptionsFull: settings.showFullDescriptions,
          sidebarWidth: clampedSidebar,
          settingsLoaded: true
        })
        usePlayerStore.setState({
          rate: settings.lastPlaybackSpeed,
          volume: settings.defaultVolume,
          skipBackSecs: settings.skipBackSecs,
          skipForwardSecs: settings.skipForwardSecs,
          voiceBoost: settings.voiceBoost
        })
      } catch {
        // Fall back to defaults already in the store while enabling persistence for later toggles.
        useUiStore.getState().setSettingsLoaded(true)
      }
      void useDownloadStore.getState().load()
      await loadLibrary()
    })()
  }, [loadLibrary])

  // Apply the theme to the document, resolving `system` against prefers-color-scheme live.
  useEffect(() => {
    const applyTheme = () => {
      const resolved =
        theme === 'system'
          ? typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : theme
      document.documentElement.setAttribute('data-theme', resolved)
    }

    applyTheme()
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  // Persist description preferences only after the saved values have loaded.
  useEffect(() => {
    if (!canPersistSetting(settingsHydrated.current)) return
    void window.api.setSetting('globalDescriptionsVisible', descriptionsVisible)
  }, [descriptionsVisible])
  useEffect(() => {
    if (!canPersistSetting(settingsHydrated.current)) return
    void window.api.setSetting('showFullDescriptions', descriptionsFull)
  }, [descriptionsFull])

  // Auto-dismiss toast notifications.
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(hideToast, 4000)
    return () => clearTimeout(timer)
  }, [toast, hideToast])

  // Wire high-frequency download progress into downloadStore, and patch episodeStore
  // only on state/error transitions or completion so the episode list doesn't churn.
  useEffect(() => {
    return window.api.onDownloadProgress((item) => {
      useDownloadStore.getState().upsert(item)

      const episode = useEpisodeStore.getState().episodes.find((e) => e.id === item.episodeId)
      if (!episode) return

      if (
        episode.downloadState !== item.state ||
        episode.downloadError !== item.error ||
        item.state === 'done'
      ) {
        useEpisodeStore.getState().patchEpisode(item.episodeId, {
          downloadState: item.state,
          downloadError: item.error,
          ...(item.state === 'done' ? { fileSize: item.bytesDone } : {})
        })

        if (item.state === 'done') {
          void window.api
            .getEpisodeDetails(item.episodeId)
            .then((details) => {
              if (!details) return
              useEpisodeStore.getState().patchEpisode(item.episodeId, {
                filePath: details.filePath,
                fileSize: details.fileSize ?? item.bytesDone
              })
            })
            .catch(() => undefined)
        }
      }
    })
  }, [])

  // Load the persisted Up Next queue and playlists on startup.
  useEffect(() => {
    void loadQueue()
    void loadPlaylists()
  }, [loadPlaylists, loadQueue])

  // Backwards-compatible settings open event.
  useEffect(() => {
    return window.api.onSettingsOpen(() => setSettingsOpen(true))
  }, [setSettingsOpen])

  // The episode context menu reports the playlist the user picked.
  useEffect(() => {
    return window.api.onPlaylistAddExisting((request) => {
      void commitPlaylistAdd({
        target: 'existing',
        playlistId: request.playlistId,
        episodeIds: request.episodeIds
      })
    })
  }, [])

  useEffect(() => {
    return window.api.onNewPlaylist((request) => setNewPlaylistIds(request.episodeIds))
  }, [])

  // Command palette (Ctrl/Cmd+K) and keyboard shortcuts help (`?`).
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(!useUiStore.getState().isPaletteOpen)
        return
      }

      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
        return
      }

      if (!typing && event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setPaletteOpen, setSettingsOpen, setShortcutsOpen])

  // Listen for update lifecycle events (including startup & periodic sweeps).
  useEffect(() => {
    return window.api.onUpdatesStarted(() => {
      setChecking(true)
      setUpdateStatus('Checking for updates…')
    })
  }, [])

  useEffect(() => {
    return window.api.onUpdateProgress((progress) => {
      if (progress.status === 'checking') {
        setChecking(true)
        setUpdateStatus(`Checking ${progress.podcastTitle}…`)
      }
    })
  }, [])

  // Sidebar and show header both read the podcast list. Refresh that list
  // on a short timer while a scan or feed check is running so the two
  // counts move together instead of waiting until the check finishes.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const schedule = (): void => {
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        void loadLibrary()
      }, 1000)
    }
    const flush = (): void => {
      if (timer) clearTimeout(timer)
      timer = null
      void loadLibrary()
    }
    const offScan = window.api.onScanProgress((progress) => {
      if (progress.phase === 'done') flush()
      else schedule()
    })
    const offUpdate = window.api.onUpdateProgress(() => {
      schedule()
    })
    return () => {
      offScan()
      offUpdate()
      if (timer) clearTimeout(timer)
    }
  }, [loadLibrary])

  useEffect(() => {
    return window.api.onUpdatesCompleted((result) => {
      setChecking(false)
      setUpdateStatus(null)
      showToast(
        `Checked ${result.feeds} podcast(s): ${result.added} new episode(s)` +
          (result.errors > 0 ? `, ${result.errors} error(s)` : ''),
        result.errors > 0 ? 'info' : 'success'
      )
      void loadLibrary()
      void refresh()
    })
  }, [loadLibrary, refresh, showToast])

  const handleCheckUpdates = useCallback(
    async (podcastId?: number) => {
      if (checkingRef.current) return
      checkingRef.current = true
      setChecking(true)
      setUpdateStatus('Checking for updates…')
      try {
        await window.api.checkForUpdates(podcastId)
      } catch (error) {
        checkingRef.current = false
        setChecking(false)
        setUpdateStatus(null)
        showToast((error as Error).message, 'error')
      }
    },
    [showToast]
  )

  // Handle native application menu commands.
  useEffect(() => {
    return window.api.onMenuAction((action: MenuAction) => {
      const ui = useUiStore.getState()
      const playerState = usePlayerStore.getState()

      switch (action) {
        case 'add-podcast':
          ui.setAddPodcastOpen(true)
          break
        case 'check-updates':
          void handleCheckUpdates()
          break
        case 'import-legacy':
          setDroppedImportPaths(undefined)
          ui.setImportOpen(true)
          break
        case 'import-opml':
          ui.setOpmlImportOpen(true)
          break
        case 'export-opml':
          void window.api
            .exportOpml()
            .then((result) => {
              if (result.ok) {
                ui.showToast(result.message ?? 'Subscriptions exported to OPML', 'success')
              } else if (result.message) {
                ui.showToast(result.message, 'error')
              }
            })
            .catch((error: Error) => ui.showToast(error.message, 'error'))
          break
        case 'open-settings':
          ui.setSettingsOpen(true)
          break
        case 'open-stats':
          ui.setStatsOpen(true)
          break
        case 'open-storage':
          ui.setStorageOpen(true)
          break
        case 'open-palette':
          ui.setPaletteOpen(!ui.isPaletteOpen)
          break
        case 'open-shortcuts':
          ui.setShortcutsOpen(true)
          break
        case 'toggle-play':
          playerRef.current?.togglePlay()
          break
        case 'skip-back':
          playerRef.current?.skip(-playerState.skipBackSecs)
          break
        case 'skip-forward':
          playerRef.current?.skip(playerState.skipForwardSecs)
          break
        case 'toggle-descriptions':
          ui.setDescriptionsVisible(!ui.descriptionsVisible)
          break
        case 'toggle-theme': {
          let next: Theme
          if (ui.theme === 'system') {
            const prefersDark =
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(prefers-color-scheme: dark)').matches
            next = prefersDark ? 'light' : 'dark'
          } else {
            next = ui.theme === 'dark' ? 'light' : 'dark'
          }
          ui.setTheme(next)
          void window.api.setSetting('theme', next)
          break
        }
        case 'toggle-voice-boost':
          playerRef.current?.setVoiceBoost(!playerState.voiceBoost)
          break
        case 'view-all':
          ui.selectPodcast(null)
          ui.setViewFilter('all')
          break
        case 'view-unplayed':
          ui.selectPodcast(null)
          ui.setViewFilter('unplayed')
          break
        case 'view-downloaded':
          ui.selectPodcast(null)
          ui.setViewFilter('downloaded')
          break
        case 'view-favorites':
          ui.selectPodcast(null)
          ui.setViewFilter('favorites')
          break
        case 'toggle-queue':
          ui.toggleRightDrawer('queue')
          break
        case 'toggle-downloads':
          ui.toggleRightDrawer('downloads')
          break
      }
    })
  }, [handleCheckUpdates])

  const handlePlay = useCallback(
    (episode: Episode) => {
      void player.playEpisode(episode)
    },
    [player]
  )

  const handlePlayAt = useCallback(
    (episode: Episode, positionSecs: number) => {
      if (usePlayerStore.getState().episodeId === episode.id) {
        player.seek(positionSecs)
        if (!usePlayerStore.getState().playing) {
          player.togglePlay()
        }
        return
      }

      void player.playEpisode(episode).then(() => {
        if (usePlayerStore.getState().episodeId !== episode.id) return
        if (!audio || audio.readyState >= 1) {
          player.seek(positionSecs)
        } else {
          const onReady = () => {
            if (usePlayerStore.getState().episodeId === episode.id) {
              player.seek(positionSecs)
            }
          }
          audio.addEventListener('loadedmetadata', onReady, { once: true })
        }
      })
    },
    [audio, player]
  )

  const handleUnsubscribe = useCallback((podcastId: number) => {
    setUnsubscribeId(podcastId)
  }, [])

  const handleRequestDeleteDownload = useCallback((episode: Episode) => {
    setPendingDeleteEpisode(episode)
  }, [])

  const confirmDeleteSingleDownload = useCallback(async () => {
    if (!pendingDeleteEpisode) return
    const target = pendingDeleteEpisode
    setDeleteBusy(true)
    try {
      const result = await window.api.deleteDownload(target.id, 'trash')
      if (!result.ok && result.message) {
        showToast(result.message, 'error')
      } else {
        useEpisodeStore.getState().patchEpisode(target.id, {
          downloadState: 'none',
          filePath: null,
          fileSize: null
        })
        showToast('Download moved to Recycle Bin', 'success')
        if (useUiStore.getState().viewFilter === 'downloaded') {
          void refresh()
        }
      }
      setPendingDeleteEpisode(null)
    } catch (error) {
      showToast((error as Error).message, 'error')
    } finally {
      setDeleteBusy(false)
    }
  }, [pendingDeleteEpisode, refresh, showToast])

  const handleBulkPlayed = useCallback(
    async (played: boolean) => {
      const ids = [...useUiStore.getState().selectedEpisodeIds]
      if (ids.length === 0) return
      setBulkBusy(true)
      try {
        await window.api.setPlayedMany({ episodeIds: ids, played })
        ids.forEach((id) => {
          useEpisodeStore.getState().patchEpisode(id, { played, playPosition: 0 })
        })
        showToast(`${ids.length} episode(s) marked ${played ? 'played' : 'unplayed'}`, 'success')
        clearSelection()
        void loadLibrary()
        void refresh()
      } catch (error) {
        showToast((error as Error).message, 'error')
      } finally {
        setBulkBusy(false)
      }
    },
    [clearSelection, loadLibrary, refresh, showToast]
  )

  const handleBulkQueue = useCallback(async () => {
    const ids = [...useUiStore.getState().selectedEpisodeIds]
    if (ids.length === 0) return
    setBulkBusy(true)
    try {
      await addManyToQueue(ids)
      showToast(`${ids.length} episode(s) added to Up Next`, 'success')
      clearSelection()
    } catch (error) {
      showToast((error as Error).message, 'error')
    } finally {
      setBulkBusy(false)
    }
  }, [addManyToQueue, clearSelection, showToast])

  const handleBulkDownload = useCallback(async () => {
    const ids = [...useUiStore.getState().selectedEpisodeIds]
    if (ids.length === 0) return
    setBulkBusy(true)
    try {
      await window.api.enqueueDownloads(ids)
      const episodes = useEpisodeStore.getState().episodes
      for (const id of ids) {
        const ep = episodes.find((e) => e.id === id)
        if (ep && (ep.downloadState === 'none' || ep.downloadState === 'error') && ep.mediaUrl) {
          useEpisodeStore.getState().patchEpisode(id, {
            downloadState: 'queued',
            downloadError: null
          })
        }
      }
      showToast(`Queued ${ids.length} episode(s) for download`, 'success')
      clearSelection()
    } catch (error) {
      showToast((error as Error).message, 'error')
    } finally {
      setBulkBusy(false)
    }
  }, [clearSelection, showToast])

  const handleBulkDeleteDownloads = useCallback(() => {
    const ids = [...useUiStore.getState().selectedEpisodeIds]
    if (ids.length === 0) return
    const episodes = useEpisodeStore.getState().episodes
    const downloadedIds = ids.filter((id) => {
      const ep = episodes.find((e) => e.id === id)
      return ep?.downloadState === 'done'
    })
    if (downloadedIds.length === 0) {
      showToast('No downloaded episodes in the current selection', 'info')
      return
    }
    setPendingBulkDeleteIds(downloadedIds)
  }, [showToast])

  const confirmBulkDeleteDownloads = useCallback(async () => {
    if (!pendingBulkDeleteIds || pendingBulkDeleteIds.length === 0) return
    const ids = pendingBulkDeleteIds
    setDeleteBusy(true)
    try {
      const result = await window.api.deleteDownloads({ episodeIds: ids, fileAction: 'trash' })
      for (const id of ids) {
        useEpisodeStore.getState().patchEpisode(id, {
          downloadState: 'none',
          filePath: null,
          fileSize: null
        })
      }
      if (!result.ok && result.message) {
        showToast(result.message, 'error')
      } else {
        showToast(`Removed ${result.fileCount ?? ids.length} download(s)`, 'success')
      }
      setPendingBulkDeleteIds(null)
      clearSelection()
      if (useUiStore.getState().viewFilter === 'downloaded') {
        void refresh()
      }
    } catch (error) {
      showToast((error as Error).message, 'error')
    } finally {
      setDeleteBusy(false)
    }
  }, [clearSelection, pendingBulkDeleteIds, refresh, showToast])

  const handleSelectAll = useCallback(() => {
    const playlistId = useUiStore.getState().selectedPlaylistId
    const ids =
      playlistId !== null
        ? usePlaylistStore.getState().episodes.map((episode) => episode.id)
        : useEpisodeStore.getState().episodes.map((episode) => episode.id)
    setSelection(ids)
  }, [setSelection])

  // Window-level drag-and-drop for importing legacy audio folders or OPML files.
  const isExternalFileDrag = (event: React.DragEvent): boolean =>
    Array.from(event.dataTransfer.types).includes('Files')

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(event)) return
    event.preventDefault()
    dragDepthRef.current += 1
    setIsDraggingFiles(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(event)) return
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false)
    }
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(event)) return
    event.preventDefault()
    dragDepthRef.current = 0
    setIsDraggingFiles(false)

    const files = Array.from(event.dataTransfer.files)
    if (files.length === 0) return

    const hasOpml = files.some((file) => /\.(opml|xml)$/i.test(file.name))
    if (hasOpml) {
      setOpmlImportOpen(true)
      showToast('OPML file detected — choose it in the importer to subscribe', 'info')
      return
    }

    const paths = files
      .map((file) => (file as File & { path?: string }).path)
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)

    if (paths.length > 0) {
      setDroppedImportPaths(paths)
      setImportOpen(true)
    } else {
      setDroppedImportPaths(undefined)
      setImportOpen(true)
      showToast('Choose the folder(s) you want to import in the Import Wizard', 'info')
    }
  }

  const selectedPodcast = podcasts.find((p) => p.id === selectedPodcastId) ?? null

  useKeyboardShortcuts({
    onTogglePlay: player.togglePlay,
    onSkip: player.skip,
    onCycleRate: player.cycleRate
  })

  return (
    <div
      className="app-shell"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <TitleBar
        onCheckUpdates={() => void handleCheckUpdates()}
        checking={checking}
        updateStatus={updateStatus}
      />

      <div className="app-body">
        <Sidebar onAddPodcast={() => setAddPodcastOpen(true)} />

        <main className="app-main">
          {selectedPlaylistId !== null ? (
            <PlaylistView
              playlistId={selectedPlaylistId}
              onPlay={handlePlay}
              toolbar={
                selectedEpisodeIds.size > 0 ? (
                  <BulkActionsBar
                    count={selectedEpisodeIds.size}
                    busy={bulkBusy}
                    onMarkPlayed={() => void handleBulkPlayed(true)}
                    onMarkUnplayed={() => void handleBulkPlayed(false)}
                    onAddToQueue={() => void handleBulkQueue()}
                    onDownloadSelected={() => void handleBulkDownload()}
                    onDeleteDownloads={handleBulkDeleteDownloads}
                    onSelectAll={handleSelectAll}
                    onClear={clearSelection}
                  />
                ) : null
              }
            />
          ) : (
            <>
              {selectedPodcast ? (
                <PodcastDetail
                  podcast={selectedPodcast}
                  checking={checking}
                  onCheckUpdates={(podcastId) => void handleCheckUpdates(podcastId)}
                  onUnsubscribe={handleUnsubscribe}
                  onChanged={() => {
                    void loadLibrary()
                    void refresh()
                  }}
                />
              ) : null}

              {selectedPodcastId === null ? <ContinueListening onPlay={handlePlay} /> : null}

              <FilterPanel />

              {selectedEpisodeIds.size > 0 ? (
                <BulkActionsBar
                  count={selectedEpisodeIds.size}
                  busy={bulkBusy}
                  onMarkPlayed={() => void handleBulkPlayed(true)}
                  onMarkUnplayed={() => void handleBulkPlayed(false)}
                  onAddToQueue={() => void handleBulkQueue()}
                  onDownloadSelected={() => void handleBulkDownload()}
                  onDeleteDownloads={handleBulkDeleteDownloads}
                  onSelectAll={handleSelectAll}
                  onClear={clearSelection}
                />
              ) : null}

              <EpisodeList
                onPlay={handlePlay}
                onLoadMore={loadMore}
                onRequestDeleteDownload={handleRequestDeleteDownload}
              />
            </>
          )}
        </main>

        <RightDrawer
          onPlay={handlePlay}
          onSeek={player.seek}
          onPlayAt={handlePlayAt}
          onRequestDeleteDownload={handleRequestDeleteDownload}
        />
      </div>

      <PlayerBar
        onTogglePlay={player.togglePlay}
        onSkip={player.skip}
        onSeek={player.seek}
        onSetRate={player.setRate}
        onSetVolume={player.setVolume}
        onToggleMute={player.toggleMute}
        onToggleVoiceBoost={() => player.setVoiceBoost(!usePlayerStore.getState().voiceBoost)}
      />

      <audio ref={setAudio} preload="metadata" />

      <ContextMenu
        onPlay={handlePlay}
        onRequestDeleteDownload={handleRequestDeleteDownload}
        onCheckPodcastUpdates={(podcastId) => void handleCheckUpdates(podcastId)}
        onUnsubscribe={handleUnsubscribe}
        onLibraryChanged={() => {
          void loadLibrary()
          void refresh()
        }}
      />

      {isDraggingFiles ? (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <p className="drop-overlay-title">Drop folders or OPML files to import</p>
            <p className="drop-overlay-hint">
              Audio folders open the Legacy Import Wizard; .opml files open OPML Import.
            </p>
          </div>
        </div>
      ) : null}

      {isAddPodcastOpen ? (
        <AddPodcastDialog
          onClose={() => setAddPodcastOpen(false)}
          onSubscribed={() => {
            void loadLibrary()
            void refresh()
          }}
        />
      ) : null}
      {isImportOpen ? (
        <ImportWizard
          initialPaths={droppedImportPaths}
          onClose={() => {
            setImportOpen(false)
            setDroppedImportPaths(undefined)
          }}
          onImported={() => {
            void loadLibrary()
            void refresh()
          }}
        />
      ) : null}
      {isSettingsOpen ? <SettingsDialog onClose={() => setSettingsOpen(false)} /> : null}
      {isStatsOpen ? <StatsDialog onClose={() => setStatsOpen(false)} /> : null}
      {isStorageOpen ? <StorageDialog onClose={() => setStorageOpen(false)} /> : null}
      {isOpmlImportOpen ? (
        <OpmlImportDialog
          onClose={() => setOpmlImportOpen(false)}
          onImported={() => {
            void loadLibrary()
            void refresh()
          }}
        />
      ) : null}
      {isItunesImportOpen ? (
        <ItunesImportDialog
          onClose={() => setItunesImportOpen(false)}
          onImported={() => {
            void loadLibrary()
            void refresh()
          }}
        />
      ) : null}
      {isPaletteOpen ? (
        <CommandPalette
          onPlay={handlePlay}
          onClose={() => setPaletteOpen(false)}
          onCheckUpdates={() => void handleCheckUpdates()}
          onTogglePlay={player.togglePlay}
        />
      ) : null}
      {isShortcutsOpen ? <ShortcutsDialog onClose={() => setShortcutsOpen(false)} /> : null}
      {unsubscribeId !== null ? (
        <UnsubscribeDialog
          podcastId={unsubscribeId}
          onClose={() => setUnsubscribeId(null)}
          onUnsubscribed={(podcastId) => {
            const ui = useUiStore.getState()
            if (ui.selectedPodcastId === podcastId) {
              ui.selectPodcast(null)
            }
            if (ui.detailEpisodeId !== null) {
              const detailEp =
                useEpisodeStore.getState().episodes.find((e) => e.id === ui.detailEpisodeId) ??
                useQueueStore.getState().items.find((e) => e.id === ui.detailEpisodeId)
              if (!detailEp || detailEp.podcastId === podcastId) {
                useUiStore.setState({
                  detailEpisodeId: null,
                  ...(ui.rightDrawer === 'details' ? { rightDrawer: null } : {})
                })
              }
            }
            player.stopIfPodcast(podcastId)
            void loadLibrary()
            void refresh()
            void loadQueue()
          }}
        />
      ) : null}

      {pendingDeleteEpisode ? (
        <ConfirmDialog
          title="Delete download?"
          message={`Move the downloaded file for “${pendingDeleteEpisode.title}” to the Recycle Bin?`}
          confirmLabel="Delete download"
          busy={deleteBusy}
          onConfirm={() => void confirmDeleteSingleDownload()}
          onCancel={() => setPendingDeleteEpisode(null)}
        />
      ) : null}

      {pendingBulkDeleteIds ? (
        <ConfirmDialog
          title="Delete downloads?"
          message={`Move ${pendingBulkDeleteIds.length} downloaded file(s) to the Recycle Bin?`}
          confirmLabel={`Delete ${pendingBulkDeleteIds.length} file(s)`}
          busy={deleteBusy}
          onConfirm={() => void confirmBulkDeleteDownloads()}
          onCancel={() => setPendingBulkDeleteIds(null)}
        />
      ) : null}
      {newPlaylistIds !== null ? (
        <NewPlaylistDialog episodeIds={newPlaylistIds} onClose={() => setNewPlaylistIds(null)} />
      ) : null}

      {toast ? (
        <div className={`toast toast-${toast.kind}`} onClick={hideToast}>
          {toast.message}
        </div>
      ) : null}
    </div>
  )
}
