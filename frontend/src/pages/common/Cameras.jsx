import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Circle, Search, Plus, Pencil, Trash2 } from "lucide-react";
import { getCameras } from "../../api/commonApi";
import { deleteCamera } from "../../api/adminApi";
import AddCameraModal from "../../components/admin/AddCameraModal";
import EditCameraModal from "../../components/admin/EditCameraModal";
import DeleteConfirmModal from "../../components/admin/DeleteConfirmModal";
import { useAuth } from "../../context/AuthContext";

const PAGE_SIZE = 15;

const statusStyle = {
  Online: "bg-emerald-50 text-emerald-600",
  Offline: "bg-red-50 text-red-600",
  Degraded: "bg-amber-50 text-amber-600",
};

export default function Cameras() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";

  const [cameras, setCameras] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingCamera, setEditingCamera] = useState(null);
  const [deletingCamera, setDeletingCamera] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const navigate = useNavigate();
  const sentinelRef = useRef(null);
  const requestIdRef = useRef(0);
  const isFetchingRef = useRef(false);

  const loadCameras = useCallback(
    async (targetPage = 1, append = false) => {
      if (append && isFetchingRef.current) return;
      const reqId = ++requestIdRef.current;
      isFetchingRef.current = true;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await getCameras({
          page: targetPage,
          limit: PAGE_SIZE,
          search,
          status,
        });

        if (reqId !== requestIdRef.current) return;

        const rows = result.data || [];
        setCameras((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...rows.filter((c) => !seen.has(c.id))];
        });
        setPage(result.page);
        setTotal(result.total ?? rows.length);
        setHasMore(result.page < result.totalPages);
      } catch (err) {
        console.error("Failed to load cameras", err);
      } finally {
        if (reqId === requestIdRef.current) {
          isFetchingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [search, status]
  );

  useEffect(() => {
    const timer = setTimeout(() => loadCameras(1, false), 400);
    return () => clearTimeout(timer);
  }, [loadCameras]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !isFetchingRef.current) {
          loadCameras(page + 1, true);
        }
      },
      { rootMargin: "200px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, page, loadCameras]);

  const handleDelete = async () => {
    setDeleteLoading(true);
    try {
      await deleteCamera(deletingCamera.id);
      setDeletingCamera(null);
      loadCameras(1, false);
    } catch (err) {
      console.error("Failed to delete camera", err);
    } finally {
      setDeleteLoading(false);
    }
  };

  const detailPath = (id) => (isAdmin ? `/admin/cameras/${id}` : `/technician/cameras/${id}`);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-slate-800">Cameras</h1>
        {isAdmin && (
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-700"
          >
            <Plus size={16} /> Add Camera
          </button>
        )}
      </div>

      <div className="flex gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name or location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 text-sm">
          <option value="">All Status</option>
          <option value="Online">Online</option>
          <option value="Offline">Offline</option>
          <option value="Degraded">Degraded</option>
        </select>
      </div>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Location</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} className="px-5 py-6 text-center text-slate-400">Loading...</td></tr>
            ) : cameras.length === 0 ? (
              <tr><td colSpan={4} className="px-5 py-6 text-center text-slate-400">No cameras found</td></tr>
            ) : (
              cameras.map((cam) => (
                <tr key={cam.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                  <td className="px-5 py-3.5 font-medium text-slate-700">{cam.name}</td>
                  <td className="px-5 py-3.5 text-slate-600">{cam.location}</td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${statusStyle[cam.current_status]}`}>
                      <Circle size={6} className="fill-current" />
                      {cam.current_status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right space-x-2">
                    <button
                      onClick={() => navigate(detailPath(cam.id))}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-700"
                    >
                      Show Detail
                    </button>
                    {isAdmin && (
                      <>
                        <button onClick={() => setEditingCamera(cam)} className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50" title="Edit">
                          <Pencil size={14} />
                        </button>
                        <button onClick={() => setDeletingCamera(cam)} className="p-1.5 rounded-lg border border-slate-200 text-red-500 hover:bg-red-50" title="Delete">
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div ref={sentinelRef} className="px-5 py-3 border-t border-slate-100 text-center text-xs text-slate-400">
          {loadingMore
            ? "Loading more cameras..."
            : !loading && cameras.length > 0
            ? `Showing ${cameras.length} of ${total} cameras`
            : null}
        </div>
      </section>

      {isAdmin && showAddModal && (
        <AddCameraModal onClose={() => setShowAddModal(false)} onCreated={() => loadCameras(1, false)} />
      )}
      {isAdmin && editingCamera && (
        <EditCameraModal camera={editingCamera} onClose={() => setEditingCamera(null)} onUpdated={() => loadCameras(1, false)} />
      )}
      {isAdmin && deletingCamera && (
        <DeleteConfirmModal
          title="Delete Camera"
          message={`Are you sure you want to delete "${deletingCamera.name}"? This camera will be hidden but its history will be preserved.`}
          onCancel={() => setDeletingCamera(null)}
          onConfirm={handleDelete}
          loading={deleteLoading}
        />
      )}
    </div>
  );
}
