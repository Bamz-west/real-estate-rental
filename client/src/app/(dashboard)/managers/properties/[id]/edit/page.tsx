"use client";

import {
  useGetPropertyQuery,
  useUpdatePropertyMutation,
  useDeletePropertyMutation,
  useSubmitForReviewMutation,
  useGetAuthUserQuery,
} from "@/state/api";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/custom-select";
import {
  PropertyTypeEnum,
  PropertyTypeLabels,
  NIGERIAN_CITIES,
  ALL_CITIES,
} from "@/lib/constants";
import { ArrowLeft, Save, Trash2, Send, Loader2 } from "lucide-react";
import Header from "@/components/Header";
import Link from "next/link";
import LeaseClauseEditor from "@/components/LeaseClauseEditor";
import { toast } from "sonner";

const EditPropertyPage = () => {
  const { id } = useParams();
  const router = useRouter();
  const propertyId = Number(id);
  const { data: authUser } = useGetAuthUserQuery();
  const { data: property, isLoading } = useGetPropertyQuery(propertyId);
  const [updateProperty, { isLoading: updating }] = useUpdatePropertyMutation();
  const [deleteProperty, { isLoading: deleting }] = useDeletePropertyMutation();
  const [submitForReview, { isLoading: submitting }] = useSubmitForReviewMutation();

  const [form, setForm] = useState({
    name: "",
    description: "",
    pricePerMonth: 0,
    pricePerAnnum: 0,
    securityDeposit: 0,
    applicationFee: 0,
    agencyFeePct: 0,
    beds: 1,
    baths: 1,
    squareFeet: 0,
    propertyType: "",
    isPetsAllowed: false,
    isParkingIncluded: false,
    isFurnished: false,
    isServiced: false,
    totalUnits: 1,
    city: "Lagos",
    neighborhood: "",
    listingMode: "LongTerm",
    nightlyPrice: 0,
    minNights: 1,
    maxNights: 30,
    cleaningFee: 0,
    cautionDeposit: 0,
    instantBook: false,
    checkInTime: "14:00",
    checkOutTime: "11:00",
    houseRules: "",
    cancellationPolicy: "",
    videoTourUrl: "",
    virtualTourUrl: "",
  });

  useEffect(() => {
    if (property) {
      setForm({
        name: property.name || "",
        description: property.description || "",
        pricePerMonth: property.pricePerMonth || 0,
        pricePerAnnum: property.pricePerAnnum || 0,
        securityDeposit: property.securityDeposit || 0,
        applicationFee: property.applicationFee || 0,
        agencyFeePct: (property as any).agencyFeePct || 0,
        beds: property.beds || 1,
        baths: property.baths || 1,
        squareFeet: property.squareFeet || 0,
        propertyType: property.propertyType || "",
        isPetsAllowed: property.isPetsAllowed || false,
        isParkingIncluded: property.isParkingIncluded || false,
        isFurnished: property.isFurnished || false,
        isServiced: property.isServiced || false,
        totalUnits: property.totalUnits || 1,
        city: (property as any).location?.city || "Lagos",
        neighborhood: property.neighborhood || "",
        listingMode: property.listingMode || "LongTerm",
        nightlyPrice: property.nightlyPrice || 0,
        minNights: property.minNights || 1,
        maxNights: property.maxNights || 30,
        cleaningFee: property.cleaningFee || 0,
        cautionDeposit: property.cautionDeposit || 0,
        instantBook: property.instantBook || false,
        checkInTime: property.checkInTime || "14:00",
        checkOutTime: property.checkOutTime || "11:00",
        houseRules: property.houseRules || "",
        cancellationPolicy: property.cancellationPolicy || "",
        videoTourUrl: property.videoTourUrl || "",
        virtualTourUrl: property.virtualTourUrl || "",
      });
    }
  }, [property]);

  const neighborhoodOptions = form.city && NIGERIAN_CITIES[form.city]
    ? Object.entries(NIGERIAN_CITIES[form.city].zones).flatMap(([zone, areas]) =>
        areas.map((area) => ({ value: area, label: `${area} (${zone})` }))
      )
    : [];

  const isLandlord = authUser?.userRole?.toLowerCase() === "landlord";
  const propertiesPath = isLandlord ? "/landlords/properties" : "/managers/properties";

  const handleSave = async () => {
    // Annual rent is always derived from the monthly rent — never send a stale
    // value the server would otherwise honour.
    const pricePerAnnum = (Number(form.pricePerMonth) || 0) * 12;
    try {
      await updateProperty({ id: propertyId, ...form, pricePerAnnum }).unwrap();
    } catch (err: any) {
      // The server rejects things the form can't check for itself — an
      // unsupported tour host, for one. Navigating away would hide that.
      toast.error(err?.data?.message || "Couldn't save your changes. Please try again.");
      return;
    }
    router.push(propertiesPath);
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to remove this property? This cannot be undone.")) return;
    await deleteProperty(propertyId);
    router.push(propertiesPath);
  };

  const handleSubmitForReview = async () => {
    await submitForReview(propertyId);
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  if (!property) return <div className="p-8 text-center text-muted-foreground">Property not found</div>;

  const canSubmitForReview = property.status === "Draft" || property.status === "Rejected";

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      <Link
        href={propertiesPath}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        scroll={false}
      >
        <ArrowLeft className="w-4 h-4" /> Back to Properties
      </Link>

      <div className="flex justify-between items-start">
        <Header title="Edit Property" subTitle={`Status: ${property.status}`} />
        <div className="flex gap-2">
          {canSubmitForReview && (
            <Button
              onClick={handleSubmitForReview}
              disabled={submitting}
              className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
              Submit for Review
            </Button>
          )}
          <Button
            onClick={handleDelete}
            disabled={deleting}
            variant="outline"
            className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50"
          >
            <Trash2 className="w-4 h-4 mr-1.5" /> Remove
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-2xl border border-border/50 shadow-sm divide-y divide-border/50">
        {/* Basic Info */}
        <div className="p-6 space-y-4">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Basic Information</h2>
          <div>
            <label className="text-sm font-medium text-foreground mb-1 block">Property Name</label>
            <Input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="rounded-xl border-border/50"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-foreground mb-1 block">Description</label>
            <textarea
              className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
              rows={4}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
        </div>

        {/* Pricing */}
        <div className="p-6 space-y-4">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pricing</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Monthly Rent ({"\u20A6"})</label>
              <Input
                type="number"
                value={form.pricePerMonth || ""}
                onChange={(e) => setForm((p) => ({ ...p, pricePerMonth: Number(e.target.value) }))}
                className="rounded-xl border-border/50"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Annual Rent ({"\u20A6"})</label>
              <Input
                type="text"
                inputMode="numeric"
                readOnly
                disabled
                value={(Number(form.pricePerMonth) || 0) * 12 ? ((Number(form.pricePerMonth) || 0) * 12).toLocaleString() : ""}
                className="rounded-xl border-border/50 bg-muted/50 cursor-not-allowed"
              />
              <p className="text-xs text-muted-foreground mt-1">Auto-calculated as 12&times; the monthly rent.</p>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Security Deposit ({"\u20A6"})</label>
              <Input
                type="number"
                value={form.securityDeposit || ""}
                onChange={(e) => setForm((p) => ({ ...p, securityDeposit: Number(e.target.value) }))}
                className="rounded-xl border-border/50"
              />
            </div>
            {isLandlord ? (
              <div className="flex items-end">
                <p className="text-xs text-muted-foreground">
                  Verification (\u20A610,000), legal (10% of annual rent) and the agency fee
                  (10%, managed by Havyn) are set by the platform automatically.
                </p>
              </div>
            ) : (
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Agency Fee (% of annual rent)</label>
                <Input
                  type="number"
                  min={0}
                  max={10}
                  value={form.agencyFeePct || ""}
                  onChange={(e) => setForm((p) => ({ ...p, agencyFeePct: Number(e.target.value) }))}
                  className="rounded-xl border-border/50"
                />
                <p className="text-xs text-muted-foreground mt-1">Capped at 10%. Verification (\u20A610,000) and legal (10%) are platform-set.</p>
              </div>
            )}
          </div>
        </div>

        {/* Details */}
        <div className="p-6 space-y-4">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Property Details</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Beds</label>
              <Input
                type="number"
                value={form.beds || ""}
                onChange={(e) => setForm((p) => ({ ...p, beds: Number(e.target.value) }))}
                className="rounded-xl border-border/50"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Baths</label>
              <Input
                type="number"
                value={form.baths || ""}
                onChange={(e) => setForm((p) => ({ ...p, baths: Number(e.target.value) }))}
                className="rounded-xl border-border/50"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Area (sqm)</label>
              <Input
                type="number"
                value={form.squareFeet || ""}
                onChange={(e) => setForm((p) => ({ ...p, squareFeet: Number(e.target.value) }))}
                className="rounded-xl border-border/50"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">Type</label>
              <CustomSelect
                value={form.propertyType}
                onValueChange={(v) => setForm((p) => ({ ...p, propertyType: v }))}
                options={Object.keys(PropertyTypeEnum).map((type) => ({
                  value: type,
                  label: PropertyTypeLabels[type as keyof typeof PropertyTypeLabels] || type,
                }))}
                triggerClassName="rounded-xl border-border/50"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-1 block">Total Units</label>
            <Input
              type="number"
              min={1}
              value={form.totalUnits || ""}
              onChange={(e) => setForm((p) => ({ ...p, totalUnits: Number(e.target.value) }))}
              className="rounded-xl border-border/50 max-w-[200px]"
            />
            <p className="text-xs text-muted-foreground mt-1">For multi-unit buildings, enter the number of available units</p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { key: "isPetsAllowed", label: "Pets Allowed" },
              { key: "isParkingIncluded", label: "Parking" },
              { key: "isFurnished", label: "Furnished" },
              { key: "isServiced", label: "Serviced" },
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form[key as keyof typeof form] as boolean}
                  onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.checked }))}
                  className="rounded"
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        {/* Tours */}
        <div className="p-6 space-y-4">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tours</h2>

          <div>
            <label className="text-sm font-medium text-foreground mb-1 block">Video Tour URL</label>
            <Input
              type="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={form.videoTourUrl}
              onChange={(e) => setForm((p) => ({ ...p, videoTourUrl: e.target.value }))}
              className="rounded-xl border-border/50"
            />
            <p className="text-xs text-muted-foreground mt-1">YouTube or Vimeo. Leave blank if there isn&apos;t one.</p>
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-1 block">360° Tour URL</label>
            <Input
              type="url"
              placeholder="https://kuula.co/share/..."
              value={form.virtualTourUrl}
              onChange={(e) => setForm((p) => ({ ...p, virtualTourUrl: e.target.value }))}
              className="rounded-xl border-border/50"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Share link from Kuula, Matterport, Momento360, Theta360, Roundme, EyeSpy360, Cupix or iGuide.
            </p>
          </div>
        </div>

        {/* Listing Mode & Shortlet */}
        <div className="p-6 space-y-4">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Listing Mode</h2>
          <div>
            <label className="text-sm font-medium text-foreground mb-1 block">How is this property listed?</label>
            <CustomSelect
              value={form.listingMode}
              onValueChange={(v) => setForm((p) => ({ ...p, listingMode: v }))}
              options={[
                { value: "LongTerm", label: "Long-Term Rental" },
                { value: "Shortlet", label: "Shortlet (Short Stay)" },
                { value: "Both", label: "Both (Long-Term & Shortlet)" },
              ]}
              triggerClassName="rounded-xl border-border/50"
            />
          </div>

          {(form.listingMode === "Shortlet" || form.listingMode === "Both") && (
            <div className="space-y-4 bg-muted/50 rounded-xl p-4 border border-border/50">
              <p className="text-xs text-muted-foreground font-medium">Shortlet Pricing & Rules</p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Nightly Price ({"\u20A6"})</label>
                  <Input
                    type="number"
                    value={form.nightlyPrice || ""}
                    onChange={(e) => setForm((p) => ({ ...p, nightlyPrice: Number(e.target.value) }))}
                    className="rounded-xl border-border/50"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Cleaning Fee ({"\u20A6"})</label>
                  <Input
                    type="number"
                    value={form.cleaningFee || ""}
                    onChange={(e) => setForm((p) => ({ ...p, cleaningFee: Number(e.target.value) }))}
                    className="rounded-xl border-border/50"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Caution Deposit ({"\u20A6"})</label>
                  <Input
                    type="number"
                    value={form.cautionDeposit || ""}
                    onChange={(e) => setForm((p) => ({ ...p, cautionDeposit: Number(e.target.value) }))}
                    className="rounded-xl border-border/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Minimum Nights</label>
                  <Input
                    type="number"
                    min={1}
                    value={form.minNights || ""}
                    onChange={(e) => setForm((p) => ({ ...p, minNights: Number(e.target.value) }))}
                    className="rounded-xl border-border/50"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Maximum Nights</label>
                  <Input
                    type="number"
                    min={1}
                    value={form.maxNights || ""}
                    onChange={(e) => setForm((p) => ({ ...p, maxNights: Number(e.target.value) }))}
                    className="rounded-xl border-border/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Check-in Time</label>
                  <CustomSelect
                    value={form.checkInTime}
                    onValueChange={(v) => setForm((p) => ({ ...p, checkInTime: v }))}
                    options={[
                      { value: "12:00", label: "12:00 PM" },
                      { value: "13:00", label: "1:00 PM" },
                      { value: "14:00", label: "2:00 PM" },
                      { value: "15:00", label: "3:00 PM" },
                      { value: "16:00", label: "4:00 PM" },
                    ]}
                    triggerClassName="rounded-xl border-border/50"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Check-out Time</label>
                  <CustomSelect
                    value={form.checkOutTime}
                    onValueChange={(v) => setForm((p) => ({ ...p, checkOutTime: v }))}
                    options={[
                      { value: "10:00", label: "10:00 AM" },
                      { value: "11:00", label: "11:00 AM" },
                      { value: "12:00", label: "12:00 PM" },
                    ]}
                    triggerClassName="rounded-xl border-border/50"
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Cancellation Policy</label>
                <CustomSelect
                  value={form.cancellationPolicy}
                  onValueChange={(v) => setForm((p) => ({ ...p, cancellationPolicy: v }))}
                  options={[
                    { value: "Flexible", label: "Flexible \u2014 Full refund 24hrs before" },
                    { value: "Moderate", label: "Moderate \u2014 Full refund 5+ days before" },
                    { value: "Strict", label: "Strict \u2014 Full refund 14+ days before" },
                    { value: "NonRefundable", label: "Non-Refundable" },
                  ]}
                  triggerClassName="rounded-xl border-border/50"
                />
              </div>

              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">House Rules</label>
                <textarea
                  className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  rows={3}
                  placeholder="e.g. No smoking, no parties, quiet hours after 10pm..."
                  value={form.houseRules}
                  onChange={(e) => setForm((p) => ({ ...p, houseRules: e.target.value }))}
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.instantBook}
                  onChange={(e) => setForm((p) => ({ ...p, instantBook: e.target.checked }))}
                  className="rounded"
                />
                Instant Book (guests can book without approval)
              </label>
            </div>
          )}
        </div>

        {/* Location */}
        <div className="p-6 space-y-4">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Location</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">State</label>
              <CustomSelect
                value={form.city}
                onValueChange={(v) => setForm((p) => ({ ...p, city: v, neighborhood: "" }))}
                options={ALL_CITIES.map((c) => ({
                  value: c,
                  label: NIGERIAN_CITIES[c]?.state || c,
                }))}
                triggerClassName="rounded-xl border-border/50"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1 block">City / Area</label>
              <CustomSelect
                value={form.neighborhood}
                onValueChange={(v) => setForm((p) => ({ ...p, neighborhood: v }))}
                options={neighborhoodOptions}
                triggerClassName="rounded-xl border-border/50"
              />
            </div>
          </div>
        </div>

        {/* Tenancy agreement clause customization */}
        <div className="p-6 border-t border-border/50">
          <LeaseClauseEditor propertyId={propertyId} />
        </div>

        {/* Save */}
        <div className="p-6">
          <Button
            onClick={handleSave}
            disabled={updating}
            className="bg-primary-700 text-white w-full rounded-xl hover:bg-primary-800 h-12 text-base font-semibold"
          >
            {updating ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Save className="w-5 h-5 mr-2" /> Save Changes
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default EditPropertyPage;
