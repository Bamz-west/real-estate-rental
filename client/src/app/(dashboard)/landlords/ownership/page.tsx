"use client";

import Header from "@/components/Header";
import {
  useGetAuthUserQuery,
  useGetLandlordPropertiesQuery,
  useGetMyOwnershipVerificationsQuery,
  useSubmitOwnershipVerificationMutation,
} from "@/state/api";
import { Shield, Upload, CheckCircle, XCircle, Clock } from "lucide-react";
import { useState } from "react";

const OwnershipPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: verifications, isLoading } =
    useGetMyOwnershipVerificationsQuery();
  const { data: properties } = useGetLandlordPropertiesQuery(cognitoId!, {
    skip: !cognitoId,
  });
  const [submitVerification] = useSubmitOwnershipVerificationMutation();

  const [selectedProperty, setSelectedProperty] = useState("");
  const [docType, setDocType] = useState("CofO");
  const [file, setFile] = useState<File | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !selectedProperty) return;

    const formData = new FormData();
    formData.append("document", file);
    formData.append("propertyId", selectedProperty);
    formData.append("documentType", docType);

    await submitVerification(formData);
    setFile(null);
    setSelectedProperty("");
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case "Verified":
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case "Rejected":
        return <XCircle className="h-4 w-4 text-red-500" />;
      default:
        return <Clock className="h-4 w-4 text-yellow-500" />;
    }
  };

  const docTypeLabels: Record<string, string> = {
    CofO: "Certificate of Occupancy (C of O)",
    DeedOfAssignment: "Deed of Assignment",
    SurveyPlan: "Survey Plan",
    Receipt: "Purchase Receipt",
  };

  return (
    <div className="p-8">
      <Header
        title="Ownership Verification"
        subTitle="Verify ownership of your properties"
      />

      {/* Submit Form */}
      {properties && properties.length > 0 && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 p-6 bg-card border border-border rounded-xl space-y-4"
        >
          <h3 className="font-semibold text-foreground">
            Submit Ownership Document
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">
                Property
              </label>
              <select
                value={selectedProperty}
                onChange={(e) => setSelectedProperty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                required
              >
                <option value="">Select property...</option>
                {properties.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-sm font-medium text-muted-foreground">
                Document Type
              </label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                {Object.entries(docTypeLabels).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-muted-foreground">
              Upload Document
            </label>
            <div className="mt-1 flex items-center gap-3">
              <label className="flex items-center gap-2 px-4 py-2 border border-dashed border-input rounded-lg cursor-pointer hover:bg-accent transition-colors">
                <Upload className="h-4 w-4" />
                <span className="text-sm">
                  {file ? file.name : "Choose file..."}
                </span>
                <input
                  type="file"
                  className="hidden"
                  accept="image/*,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={!file || !selectedProperty}
            className="px-6 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
          >
            Submit for Verification
          </button>
        </form>
      )}

      {/* Verifications List */}
      <div className="mt-8">
        <h3 className="font-semibold text-foreground mb-4">
          Verification History
        </h3>

        {isLoading ? (
          <div className="animate-pulse space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 bg-muted rounded-xl" />
            ))}
          </div>
        ) : !verifications || verifications.length === 0 ? (
          <div className="text-center py-12 bg-muted/50 rounded-xl">
            <Shield className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
            <p className="text-muted-foreground">
              No ownership verifications submitted yet.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {verifications.map((v: any) => (
              <div
                key={v.id}
                className="flex items-center justify-between p-4 bg-card border border-border rounded-xl"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {v.property?.name || `Property #${v.propertyId}`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {docTypeLabels[v.documentType] || v.documentType}
                  </p>
                  {v.reviewNotes && (
                    <p className="text-sm text-muted-foreground mt-1 italic">
                      {v.reviewNotes}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {statusIcon(v.status)}
                  <span
                    className={`text-sm font-medium ${
                      v.status === "Verified"
                        ? "text-green-600"
                        : v.status === "Rejected"
                        ? "text-red-600"
                        : "text-yellow-600"
                    }`}
                  >
                    {v.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default OwnershipPage;
