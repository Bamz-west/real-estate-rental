"use client";

import { CustomFormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { ApplicationFormData, applicationSchema } from "@/lib/schemas";
import { useCreateApplicationMutation, useGetAuthUserQuery, useGetPropertyQuery } from "@/state/api";
import { zodResolver } from "@hookform/resolvers/zod/dist/zod.js";
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { ArrowLeft, ArrowRight, Check, User, Briefcase, Home, MessageSquare, ShieldAlert } from "lucide-react";
import { DatePicker } from "@/components/DatePicker";
import Link from "next/link";

const STEPS = [
  { id: 1, title: "Personal Info", icon: User },
  { id: 2, title: "Employment", icon: Briefcase },
  { id: 3, title: "Move-in Details", icon: Home },
  { id: 4, title: "Additional Info", icon: MessageSquare },
];

const INCOME_RANGES = [
  { value: "below-100000", label: "Below ₦100,000" },
  { value: "100000-200000", label: "₦100,000 - ₦200,000" },
  { value: "200000-500000", label: "₦200,000 - ₦500,000" },
  { value: "500000-1000000", label: "₦500,000 - ₦1,000,000" },
  { value: "1000000-2000000", label: "₦1M - ₦2M" },
  { value: "2000000-5000000", label: "₦2M - ₦5M" },
  { value: "above-5000000", label: "Above ₦5M" },
];

const ApplicationModal = ({
  isOpen,
  onClose,
  propertyId,
}: ApplicationModalProps) => {
  const [createApplication] = useCreateApplicationMutation();
  const { data: authUser } = useGetAuthUserQuery();
  const { data: property } = useGetPropertyQuery(propertyId);
  const [step, setStep] = useState(1);
  const isMultiUnit = (property?.totalUnits || 1) > 1;

  const form = useForm<ApplicationFormData>({
    resolver: zodResolver(applicationSchema),
    defaultValues: {
      name: "",
      email: "",
      phoneNumber: "",
      currentAddress: "",
      employmentStatus: undefined,
      employerName: "",
      monthlyIncome: "",
      moveInDate: "",
      numberOfOccupants: 1,
      unitsRequested: 1,
      hasPets: false,
      petDetails: "",
      preferredLeaseTerm: undefined,
      message: "",
    },
  });

  // Auto-populate from user profile when modal opens
  useEffect(() => {
    if (isOpen && authUser?.userInfo) {
      const info = authUser.userInfo as any;
      form.setValue("name", info.name || "");
      form.setValue("email", info.email || "");
      form.setValue("phoneNumber", info.phoneNumber || "");
      form.setValue("currentAddress", info.currentAddress || "");
    }
  }, [isOpen, authUser, form]);

  const watchEmploymentStatus = form.watch("employmentStatus");
  const watchHasPets = form.watch("hasPets");

  // Validate current step fields before advancing
  const validateStep = async (): Promise<boolean> => {
    const fieldsPerStep: Record<number, (keyof ApplicationFormData)[]> = {
      1: ["name", "email", "phoneNumber", "currentAddress"],
      2: ["employmentStatus", "monthlyIncome"],
      3: ["moveInDate", "numberOfOccupants", "hasPets", "preferredLeaseTerm"],
      4: [],
    };
    const fields = fieldsPerStep[step];
    if (fields.length === 0) return true;
    const result = await form.trigger(fields);
    return result;
  };

  const handleNext = async () => {
    const valid = await validateStep();
    if (valid) setStep((s) => Math.min(s + 1, 4));
  };

  const handleBack = () => setStep((s) => Math.max(s - 1, 1));

  const onSubmit = async (data: ApplicationFormData) => {
    if (step !== 4) return; // Guard: only allow submission from final step
    if (!authUser || authUser.userRole !== "tenant") {
      console.error("Only tenants can submit applications.");
      return;
    }

    await createApplication({
      ...data,
      applicationDate: new Date().toISOString(),
      status: "Pending",
      propertyId,
      tenantCognitoId: authUser.cognitoInfo.userId,
    } as any);
    form.reset();
    setStep(1);
    onClose();
  };

  const handleClose = () => {
    setStep(1);
    onClose();
  };

  const verificationTier = (authUser?.userInfo as any)?.verificationTier;
  const isProfileIncomplete = !verificationTier || verificationTier === "unverified";

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="bg-card max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-foreground">
            Rental Application
          </DialogTitle>
        </DialogHeader>

        {isProfileIncomplete ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-950/30 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7 text-red-500" />
            </div>
            <h3 className="font-semibold text-foreground text-lg">Complete Your Profile</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              You need to complete your profile before submitting an application. Please add your current address and ensure all required fields are filled.
            </p>
            <Link
              href="/tenants/settings"
              className="inline-block bg-primary-700 text-white px-6 py-2.5 rounded-lg hover:bg-primary-800 transition-colors text-sm font-medium"
            >
              Go to Settings
            </Link>
          </div>
        ) : (
        <>
        {/* Step Indicator */}
        <div className="flex items-center justify-between mb-6">
          {STEPS.map((s, i) => (
            <div key={s.id} className="flex items-center flex-1">
              <div className="flex flex-col items-center">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
                    step > s.id
                      ? "bg-emerald-500 text-white"
                      : step === s.id
                      ? "bg-primary-600 text-white"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {step > s.id ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <s.icon className="w-4 h-4" />
                  )}
                </div>
                <span
                  className={`text-[10px] mt-1 font-medium ${
                    step >= s.id
                      ? "text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  {s.title}
                </span>
              </div>
              {i < STEPS.length - 1 && (
                <div
                  className={`flex-1 h-0.5 mx-2 mb-5 ${
                    step > s.id ? "bg-emerald-500" : "bg-border"
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && step !== 4) {
                e.preventDefault();
              }
            }}
            className="space-y-4"
          >
            {/* Step 1: Personal Info */}
            {step === 1 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Your details are auto-filled from your profile. Update them if needed.
                </p>
                <CustomFormField
                  name="name"
                  label="Full Name"
                  type="text"
                  placeholder="Enter your full name"
                />
                <CustomFormField
                  name="email"
                  label="Email Address"
                  type="email"
                  placeholder="Enter your email"
                />
                <CustomFormField
                  name="phoneNumber"
                  label="Phone Number"
                  type="phone"
                  placeholder="Enter your phone number"
                />
                <CustomFormField
                  name="currentAddress"
                  label="Current Address"
                  type="text"
                  placeholder="Where do you currently live?"
                />
              </div>
            )}

            {/* Step 2: Employment & Income */}
            {step === 2 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Help the agent understand your financial standing.
                </p>
                <CustomFormField
                  name="employmentStatus"
                  label="Employment Status"
                  type="select"
                  options={[
                    { value: "Employed", label: "Employed" },
                    { value: "SelfEmployed", label: "Self-Employed" },
                    { value: "Student", label: "Student" },
                    { value: "Unemployed", label: "Unemployed" },
                    { value: "Retired", label: "Retired" },
                  ]}
                  placeholder="Select your employment status"
                />
                {(watchEmploymentStatus === "Employed" ||
                  watchEmploymentStatus === "SelfEmployed") && (
                  <CustomFormField
                    name="employerName"
                    label={
                      watchEmploymentStatus === "SelfEmployed"
                        ? "Business Name"
                        : "Employer Name"
                    }
                    type="text"
                    placeholder={
                      watchEmploymentStatus === "SelfEmployed"
                        ? "Enter your business name"
                        : "Enter your employer's name"
                    }
                  />
                )}
                <CustomFormField
                  name="monthlyIncome"
                  label="Monthly Income Range"
                  type="select"
                  options={INCOME_RANGES}
                  placeholder="Select your income range"
                />
              </div>
            )}

            {/* Step 3: Move-in Details */}
            {step === 3 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Tell the agent about your move-in plans.
                </p>
                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">
                    Preferred Move-in Date
                  </label>
                  <DatePicker
                    value={form.watch("moveInDate") ? new Date(form.watch("moveInDate")) : undefined}
                    onChange={(date) => {
                      if (date) {
                        const y = date.getFullYear();
                        const m = String(date.getMonth() + 1).padStart(2, "0");
                        const d = String(date.getDate()).padStart(2, "0");
                        form.setValue("moveInDate", `${y}-${m}-${d}`, { shouldValidate: true });
                      } else {
                        form.setValue("moveInDate", "", { shouldValidate: true });
                      }
                    }}
                    placeholder="Select your move-in date"
                    minDate={new Date()}
                  />
                  {form.formState.errors.moveInDate && (
                    <p className="text-red-400 text-sm mt-1">
                      {form.formState.errors.moveInDate.message}
                    </p>
                  )}
                </div>
                <CustomFormField
                  name="numberOfOccupants"
                  label="Number of Occupants"
                  type="number"
                  placeholder="How many people will live here?"
                />
                {isMultiUnit && (
                  <div>
                    <CustomFormField
                      name="unitsRequested"
                      label={`Units Requested (${(property as any)?.availableUnits ?? property?.totalUnits} available)`}
                      type="number"
                      placeholder="How many units do you need?"
                    />
                  </div>
                )}
                <CustomFormField
                  name="preferredLeaseTerm"
                  label="Preferred Lease Term"
                  type="select"
                  options={[
                    { value: "Monthly", label: "Monthly" },
                    { value: "SixMonths", label: "6 Months" },
                    { value: "OneYear", label: "1 Year" },
                    { value: "TwoYears", label: "2 Years" },
                  ]}
                  placeholder="Select lease duration"
                />
                <div className="flex items-center gap-3 p-3 rounded-lg bg-muted">
                  <input
                    type="checkbox"
                    id="hasPets"
                    {...form.register("hasPets")}
                    className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500"
                  />
                  <label
                    htmlFor="hasPets"
                    className="text-sm font-medium text-foreground cursor-pointer"
                  >
                    I have pets
                  </label>
                </div>
                {watchHasPets && (
                  <CustomFormField
                    name="petDetails"
                    label="Pet Details"
                    type="text"
                    placeholder="Type, breed, and number of pets"
                  />
                )}
              </div>
            )}

            {/* Step 4: Additional Info */}
            {step === 4 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Anything else the agent should know? This is optional.
                </p>
                <CustomFormField
                  name="message"
                  label="Message to Agent (Optional)"
                  type="textarea"
                  placeholder="Any additional information, special requests, or questions..."
                />

                {/* Summary */}
                <div className="bg-muted rounded-xl p-4 space-y-2">
                  <h4 className="text-sm font-semibold text-foreground">
                    Application Summary
                  </h4>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <span className="text-muted-foreground">Name</span>
                    <span className="text-foreground font-medium">
                      {form.getValues("name")}
                    </span>
                    <span className="text-muted-foreground">Employment</span>
                    <span className="text-foreground font-medium">
                      {form.getValues("employmentStatus")?.replace("SelfEmployed", "Self-Employed") || "—"}
                    </span>
                    <span className="text-muted-foreground">Income</span>
                    <span className="text-foreground font-medium">
                      {INCOME_RANGES.find(
                        (r) => r.value === form.getValues("monthlyIncome")
                      )?.label || "—"}
                    </span>
                    <span className="text-muted-foreground">Move-in</span>
                    <span className="text-foreground font-medium">
                      {form.getValues("moveInDate")
                        ? new Date(
                            form.getValues("moveInDate")
                          ).toLocaleDateString()
                        : "—"}
                    </span>
                    <span className="text-muted-foreground">Occupants</span>
                    <span className="text-foreground font-medium">
                      {form.getValues("numberOfOccupants")}
                    </span>
                    <span className="text-muted-foreground">Lease Term</span>
                    <span className="text-foreground font-medium">
                      {form.getValues("preferredLeaseTerm")?.replace("SixMonths", "6 Months").replace("OneYear", "1 Year").replace("TwoYears", "2 Years") || "—"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Navigation Buttons */}
            <div className="flex justify-between pt-2">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBack}
                  className="rounded-xl"
                >
                  <ArrowLeft className="w-4 h-4 mr-1" />
                  Back
                </Button>
              ) : (
                <div />
              )}

              {step < 4 ? (
                <Button
                  type="button"
                  onClick={handleNext}
                  className="bg-primary-700 text-white rounded-xl"
                >
                  Next
                  <ArrowRight className="w-4 h-4 ml-1" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  className="bg-primary-700 text-white rounded-xl"
                >
                  Submit Application
                </Button>
              )}
            </div>
          </form>
        </Form>
        </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ApplicationModal;
