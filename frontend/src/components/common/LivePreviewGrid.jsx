import { useEffect, useRef, useState } from "react";
import { Circle, Search, Maximize, X, VideoOff, RefreshCw, LayoutGrid } from "lucide-react";
import { getCameras } from "../../api/commonApi";

const statusStyle = {
  Online: "bg-emerald-50 text-emerald-600",
  Offline: "bg-red-50 text-red-600",
  Degraded: "bg-amber-50 text-amber-600",
};

const backendUrl = import.meta.env.VITE_BACKEND_URL;

const snapshotUrl = (cam) =>
  `${backendUrl}/api/cameras/${cam.id}/snapshot?t=${encodeURIComponent(cam.status_updated_at || "")}`;

const liveUrl = (cam, retryKey = 0) =>
  `${backendUrl}/api/cameras/${cam.id}/live?r=${retryKey}`;

const getGridColsClass = (count) => {
  if (count <= 1) return "grid-cols-1";
  if (count <= 4) return "grid-cols-1 sm:grid-cols-2";
  if (count <= 9) return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
  return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
};

function CameraFeedCard({ cam, isFullscreenOpen, fillCell, onExpand }) {
  const [streamFailed, setStreamFailed] = useState(false);
  const [forceTry, setForceTry] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setStreamFailed(false);
    setForceTry(false);
  }, [cam.id, cam.stream_url, cam.current_status]);

  const hasStream = Boolean(cam.stream_url);
  const canStream = hasStream && (cam.current_status !== "Offline" || forceTry);
  const showLive = canStream && !streamFailed && !isFullscreenOpen;

  const handleRetry = () => {
    setStreamFailed(false);
    setForceTry(true);
    setRetryKey((k) => k + 1);
  };

  return (
    <div
      className={`bg-black rounded-md overflow-hidden relative border border-slate-800 group ${
        fillCell ? "w-full min-h-[180px] lg:min-h-0 lg:h-full" : "aspect-video"
      }`}
    >
      {showLive ? (
        <img
          src={liveUrl(cam, retryKey)}
          alt={`${cam.name} live`}
          onError={() => setStreamFailed(true)}
          className="w-full h-full object-cover bg-black"
        />
      ) : (
        <>
          <img
            src={snapshotUrl(cam)}
            alt={cam.name}
            className="w-full h-full object-cover bg-black"
          />
          {!isFullscreenOpen && (
            <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-1.5 p-2 text-center">
              <VideoOff size={18} className="text-white/75" />
              <span className="text-white/85 text-xs font-medium">
                {!hasStream
                  ? "Stream not configured"
                  : streamFailed
                  ? "Live stream unavailable"
                  : "Camera Offline"}
              </span>
              {hasStream && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs transition-colors"
                >
                  <RefreshCw size={12} />
                  Retry Live
                </button>
              )}
            </div>
          )}
        </>
      )}

      <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2 py-0.5 rounded bg-black/65 text-white text-xs font-medium truncate">
          {cam.location} <span className="text-white/70 font-normal">· {cam.name}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
            statusStyle[cam.current_status] || "bg-slate-100 text-slate-600"
          }`}
        >
          <Circle size={6} className={`fill-current ${showLive ? "animate-pulse" : ""}`} />
          {cam.current_status}
        </span>
      </div>

      {hasStream && (
        <button
          type="button"
          onClick={() => onExpand(cam)}
          className="absolute bottom-2 right-2 p-1.5 rounded bg-black/65 text-white hover:bg-black/85 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
          title="Expand camera"
        >
          <Maximize size={14} />
        </button>
      )}
    </div>
  );
}

export default function LivePreviewGrid({ onClose }) {
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [fullscreenCamera, setFullscreenCamera] = useState(null);
  const [fullscreenError, setFullscreenError] = useState(false);

  const loadCameras = async () => {
    setLoading(true);
    try {
      const result = await getCameras({ search, status, limit: 1000 });
      setCameras(result.data || []);
    } catch (err) {
      console.error("Failed to load cameras", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => loadCameras(), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, status]);

  useEffect(() => {
    if (!fullscreenCamera && !onClose) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (fullscreenCamera) {
        setFullscreenCamera(null);
      } else {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreenCamera, onClose]);

  const handleExpand = (cam) => {
    setFullscreenError(false);
    setFullscreenCamera(cam);
  };

  const fillGrid = cameras.length > 0 && cameras.length <= 16;

  return (
    <div className="w-full h-full flex flex-col bg-slate-950 text-white overflow-hidden">
      <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <LayoutGrid size={16} className="text-emerald-400" />
          <span className="text-sm font-semibold">Live Camera Grid</span>
          <span className="text-xs text-slate-400">({cameras.length})</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-44 sm:w-56">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search name or location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-md text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-slate-500"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-slate-500"
          >
            <option value="">All Status</option>
            <option value="Online">Online</option>
            <option value="Degraded">Degraded</option>
            <option value="Offline">Offline</option>
          </select>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-medium"
            >
              <X size={14} />
              Exit
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 p-1.5 overflow-y-auto">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1.5 lg:h-full lg:auto-rows-fr">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="min-h-[180px] lg:min-h-0 rounded-md bg-slate-900 animate-pulse" />
            ))}
          </div>
        ) : cameras.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400">
            No cameras found
          </div>
        ) : (
          <div
            className={`grid gap-1.5 ${getGridColsClass(cameras.length)} ${
              fillGrid ? "lg:h-full lg:auto-rows-fr" : ""
            }`}
          >
            {cameras.map((cam) => (
              <CameraFeedCard
                key={cam.id}
                cam={cam}
                isFullscreenOpen={fullscreenCamera?.id === cam.id}
                fillCell={fillGrid}
                onExpand={handleExpand}
              />
            ))}
          </div>
        )}
      </div>

      {fullscreenCamera && (
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center p-2">
          <div className="relative w-full h-full flex items-center justify-center">
            <img
              src={
                fullscreenCamera.stream_url && !fullscreenError
                  ? liveUrl(fullscreenCamera, "fs")
                  : snapshotUrl(fullscreenCamera)
              }
              alt={`${fullscreenCamera.name} fullscreen`}
              onError={() => setFullscreenError(true)}
              className="max-w-full max-h-full object-contain"
            />

            <div className="absolute top-2 left-2 flex items-center gap-2">
              <span className="px-3 py-1 rounded bg-black/70 text-white text-xs font-medium">
                {fullscreenCamera.location} · {fullscreenCamera.name}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                  statusStyle[fullscreenCamera.current_status] || "bg-slate-100 text-slate-600"
                }`}
              >
                {fullscreenCamera.current_status}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setFullscreenCamera(null)}
              className="absolute top-2 right-2 p-2 rounded bg-black/70 text-white hover:bg-black"
              title="Back to grid"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function LivePreviewButton() {
  const [open, setOpen] = useState(false);
  const enteredBrowserFullscreen = useRef(false);

  const handleOpen = () => {
    setOpen(true);
    const root = document.documentElement;
    if (root.requestFullscreen && !document.fullscreenElement) {
      root
        .requestFullscreen()
        .then(() => {
          enteredBrowserFullscreen.current = true;
        })
        .catch(() => {
          enteredBrowserFullscreen.current = false;
        });
    }
  };

  const handleClose = () => {
    setOpen(false);
    enteredBrowserFullscreen.current = false;
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredBrowserFullscreen.current) {
        enteredBrowserFullscreen.current = false;
        setOpen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-700 transition-colors"
      >
        <LayoutGrid size={15} />
        Live Camera Grid
      </button>

      {open && (
        <div className="fixed inset-0 z-40 w-screen h-screen bg-slate-950">
          <LivePreviewGrid onClose={handleClose} />
        </div>
      )}
    </>
  );
}
