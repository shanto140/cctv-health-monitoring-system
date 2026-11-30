import { useEffect, useState } from "react";
import { Circle, Search, Play, Maximize, X, VideoOff } from "lucide-react";
import { getCameras } from "../../api/commonApi";

const statusStyle = {
  Online: "bg-emerald-50 text-emerald-600",
  Offline: "bg-red-50 text-red-600",
  Degraded: "bg-amber-50 text-amber-600",
};

export default function LivePreviewGrid() {
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [selectedCamera, setSelectedCamera] = useState(null); // currently spotlighted camera
  const [isPlaying, setIsPlaying] = useState(false); // snapshot vs live for the spotlighted camera
  const [isFullscreen, setIsFullscreen] = useState(false);

  const loadCameras = async () => {
    setLoading(true);
    try {
      // no pagination — pull the full list, sidebar scrolls through all of them.
      // backend defaults to limit=10 if not passed, so we explicitly ask for a
      // large page size instead.
      const result = await getCameras({ search, limit: 1000 });
      setCameras(result.data);

      // default the spotlight to the first camera on first load
      setSelectedCamera((prev) => prev ?? (result.data.length > 0 ? result.data[0] : null));
    } catch (err) {
      console.error("Failed to load cameras", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => loadCameras(), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const handleSelectCamera = (cam) => {
    setSelectedCamera(cam);
    setIsPlaying(false); // switching cameras always resets to snapshot, not auto-play
    setIsFullscreen(false);
  };

  const snapshotUrl = (cam) =>
    `${import.meta.env.VITE_BACKEND_URL}/api/cameras/${cam.id}/snapshot?t=${cam.status_updated_at}`;

  const hasStream = Boolean(selectedCamera?.stream_url);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-800">Live Preview</h1>
        <p className="text-sm text-slate-500">Select a camera to view it live</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
        {/* MAIN SPOTLIGHT */}
        <div
          className={`bg-slate-900 rounded-xl overflow-hidden relative ${
            isFullscreen ? "fixed inset-0 z-50 rounded-none" : "aspect-video"
          }`}
        >
          {selectedCamera ? (
            <>
              {isPlaying && hasStream ? (
                <img
                  src={`${import.meta.env.VITE_BACKEND_URL}/api/cameras/${selectedCamera.id}/live`}
                  alt={`${selectedCamera.name} live`}
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <>
                  <img
                    src={snapshotUrl(selectedCamera)}
                    alt={selectedCamera.name}
                    className="w-full h-full object-contain bg-black"
                  />
                  {hasStream ? (
                    <button
                      onClick={() => setIsPlaying(true)}
                      className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors"
                      title="Play live video"
                    >
                      <span className="w-16 h-16 rounded-full bg-white/90 flex items-center justify-center">
                        <Play size={26} className="text-slate-900 ml-1" fill="currentColor" />
                      </span>
                    </button>
                  ) : (
                    // no stream_url configured for this camera — don't offer a
                    // play button that would just show a broken/black video
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40">
                      <VideoOff size={22} className="text-white/70" />
                      <span className="text-white/70 text-xs">Live stream not configured</span>
                    </div>
                  )}
                </>
              )}

              {/* top info bar */}
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                <span className="px-2.5 py-1 rounded-lg bg-black/50 text-white text-xs font-medium">
                  {selectedCamera.location}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusStyle[selectedCamera.current_status]}`}
                >
                  {selectedCamera.current_status}
                </span>
              </div>

              {/* fullscreen control — only while live */}
              {isPlaying && hasStream && (
                <button
                  onClick={() => setIsFullscreen((f) => !f)}
                  className="absolute bottom-3 right-3 p-2 rounded-lg bg-black/50 text-white hover:bg-black/70"
                  title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                >
                  {isFullscreen ? <X size={16} /> : <Maximize size={16} />}
                </button>
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-500 text-sm">
              {loading ? "Loading..." : "No camera selected"}
            </div>
          )}
        </div>

        {/* SIDEBAR — continuous scrollable list, no pagination */}
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by location..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[520px] divide-y divide-slate-50">
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-3 flex gap-3">
                  <div className="w-20 h-14 rounded-lg bg-slate-100 animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 w-3/4 bg-slate-100 rounded animate-pulse" />
                    <div className="h-2.5 w-1/2 bg-slate-100 rounded animate-pulse" />
                  </div>
                </div>
              ))
            ) : cameras.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No cameras found</div>
            ) : (
              cameras.map((cam) => {
                const isSelected = selectedCamera?.id === cam.id;
                return (
                  <button
                    key={cam.id}
                    onClick={() => handleSelectCamera(cam)}
                    className={`w-full flex gap-3 p-3 text-left transition-colors ${
                      isSelected ? "bg-slate-50" : "hover:bg-slate-50/60"
                    }`}
                  >
                    <div className="w-20 h-14 rounded-lg overflow-hidden bg-slate-900 shrink-0 relative">
                      <img
                        src={snapshotUrl(cam)}
                        alt={cam.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-medium text-slate-800 truncate">{cam.location}</p>
                      </div>
                      <p className="text-xs text-slate-400 truncate">{cam.name}</p>
                      <span
                        className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${statusStyle[cam.current_status]}`}
                      >
                        <Circle size={5} className="fill-current" />
                        {cam.current_status}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}