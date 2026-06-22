"use client";

import {
  useGetMyMaintenanceRequestsQuery,
  useCreateMaintenanceRequestMutation,
  useGetCurrentResidencesQuery,
  useGetAuthUserQuery,
} from "@/state/api";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/custom-select";
import { Wrench, Plus, Clock, CheckCircle, Camera, X } from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";

const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
  Submitted: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Acknowledged: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
  InProgress: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Completed: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Cancelled: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

const priorityConfig: Record<string, { color: string }> = {
  Low: { color: "text-muted-foreground" },
  Medium: { color: "text-amber-600" },
  High: { color: "text-orange-600" },
  Emergency: { color: "text-rose-600" },
};

const MaintenancePage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: requests = [], isLoading } = useGetMyMaintenanceRequestsQuery();
  const { data: residences = [] } = useGetCurrentResidencesQuery(cognitoId!, { skip: !cognitoId });
  const [createRequest] = useCreateMaintenanceRequestMutation();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", category: "General", priority: "Medium", propertyId: "" });
  const [photos, setPhotos] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addPhotos = (incoming: FileList | null) => {
    if (!incoming) return;
    const images = Array.from(incoming).filter((f) => f.type.startsWith("image/"));
    setPhotos((prev) => [...prev, ...images].slice(0, 5));
  };

  const handleSubmit = async () => {
    if (!form.title || !form.description || !form.propertyId) return;
    const fd = new FormData();
    fd.append("title", form.title);
    fd.append("description", form.description);
    fd.append("category", form.category);
    fd.append("priority", form.priority);
    fd.append("propertyId", form.propertyId);
    photos.forEach((p) => fd.append("photos", p));
    await createRequest(fd);
    setForm({ title: "", description: "", category: "General", priority: "Medium", propertyId: "" });
    setPhotos([]);
    setShowForm(false);
  };

  if (isLoading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <Header title="Maintenance Requests" subTitle="Submit and track property maintenance issues" />
        <Button onClick={() => setShowForm(!showForm)} className="bg-primary-700 text-white rounded-xl hover:bg-primary-800">
          <Plus className="w-4 h-4 mr-1.5" /> New Request
        </Button>
      </div>

      {showForm && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card rounded-2xl border border-border/50 shadow-sm p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Submit a Request</h3>

          <CustomSelect
            value={form.propertyId}
            onValueChange={(v) => setForm((p) => ({ ...p, propertyId: v }))}
            placeholder="Select Property"
            options={residences.map((r: any) => ({ value: String(r.id), label: r.name }))}
            triggerClassName="rounded-xl border-border/50"
          />

          <Input placeholder="Title (e.g. Leaking pipe)" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} className="rounded-xl border-border/50" />

          <textarea className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300" rows={3} placeholder="Describe the issue..." value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />

          <div className="flex gap-3">
            <CustomSelect
              value={form.category}
              onValueChange={(v) => setForm((p) => ({ ...p, category: v }))}
              options={["General","Plumbing","Electrical","HVAC","Doors & Windows","Pest Control"].map((c) => ({ value: c, label: c }))}
              triggerClassName="rounded-xl border-border/50"
            />

            <CustomSelect
              value={form.priority}
              onValueChange={(v) => setForm((p) => ({ ...p, priority: v }))}
              options={["Low","Medium","High","Emergency"].map((p) => ({ value: p, label: p }))}
              triggerClassName="rounded-xl border-border/50"
            />
          </div>

          {/* Photos of the issue */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }}
            />
            <div className="flex flex-wrap items-center gap-2">
              {photos.map((p, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={URL.createObjectURL(p)} alt={p.name} className="w-16 h-16 object-cover rounded-xl border border-border/50" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute -top-1.5 -right-1.5 bg-foreground text-background rounded-full p-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {photos.length < 5 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-16 h-16 rounded-xl border border-dashed border-border flex flex-col items-center justify-center gap-0.5 text-muted-foreground hover:border-primary-400 hover:text-primary-700 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span className="text-[10px]">Photo</span>
                </button>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">Add up to 5 photos of the issue — it helps us fix it faster.</p>
          </div>

          <div className="flex gap-2">
            <Button onClick={handleSubmit} disabled={!form.title || !form.propertyId} className="bg-primary-700 text-white rounded-xl hover:bg-primary-800">Submit</Button>
            <Button variant="outline" className="rounded-xl" onClick={() => setShowForm(false)}>Cancel</Button>
          </div>
        </motion.div>
      )}

      {requests.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Wrench className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No maintenance requests yet</p>
          <p className="text-muted-foreground text-xs mt-1">Submit a request when something needs fixing</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req: any, i: number) => {
            const status = statusConfig[req.status] || statusConfig.Submitted;
            const priority = priorityConfig[req.priority] || priorityConfig.Medium;

            return (
              <motion.div
                key={req.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-card rounded-2xl border border-border/50 shadow-sm p-5"
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h3 className="font-semibold text-foreground">{req.title}</h3>
                    <p className="text-sm text-muted-foreground mt-0.5">{req.property?.name}</p>
                  </div>
                  <div className="flex gap-2 items-center">
                    <span className={`text-xs font-semibold ${priority.color}`}>{req.priority}</span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${status.bg} ${status.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                      {req.status}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-muted-foreground mb-3 leading-relaxed">{req.description}</p>

                {req.photoUrls?.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-3">
                    {req.photoUrls.map((url: string, idx: number) => (
                      <a key={idx} href={url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Issue photo ${idx + 1}`} className="w-16 h-16 object-cover rounded-xl border border-border/50 hover:opacity-80 transition-opacity" />
                      </a>
                    ))}
                  </div>
                )}

                <div className="flex gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Wrench className="w-3 h-3" /> {req.category}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {new Date(req.createdAt).toLocaleDateString()}
                  </span>
                  {req.resolvedAt && (
                    <span className="flex items-center gap-1">
                      <CheckCircle className="w-3 h-3 text-emerald-500" /> {new Date(req.resolvedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MaintenancePage;
