"use client";

import { useCreatePropertyMutation, useGetAuthUserQuery, useGenerateDescriptionMutation, useSuggestPriceMutation } from "@/state/api";
import { useForm } from "react-hook-form";
import { useEffect, useRef, useState } from "react";
import { PropertyFormData, propertySchema } from "@/lib/schemas";
import { zodResolver } from "@hookform/resolvers/zod";
import Header from "@/components/Header";
import { Form } from "@/components/ui/form";
import { CustomFormField } from "@/components/FormField";
import { PropertyTypeEnum, PropertyTypeLabels, AmenityEnum, AmenityLabels, HighlightEnum, HighlightLabels, NIGERIAN_CITIES, ALL_CITIES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { Sparkles, Loader2, ShieldAlert, TrendingUp } from "lucide-react";
import { formatNaira } from "@/lib/utils";
import Link from "next/link";
import AddressAutocomplete from "@/components/AddressAutocomplete";
import { toast } from "sonner";


const NewProperty = () => {

    const router = useRouter();

    const [createProperty] = useCreatePropertyMutation();
    const [generateDescription, { isLoading: generating }] = useGenerateDescriptionMutation();
    const [suggestPrice, { isLoading: suggestingPrice }] = useSuggestPriceMutation();
    const { data: authUser } = useGetAuthUserQuery();
    const coordinatesRef = useRef<{ lat: number; lng: number } | null>(null);
    const [priceSuggestion, setPriceSuggestion] = useState<{ low: number; mid: number; high: number; reasoning: string } | null>(null);

    const form = useForm<PropertyFormData>({
        resolver: zodResolver(propertySchema),
        defaultValues: {
            name: "",
            description: "",
            pricePerMonth: 500000,
            pricePerAnnum: undefined,
            securityDeposit: 500000,
            applicationFee: 50000,
            serviceFee: undefined,
            agencyFeePct: 10,
            legalFee: undefined,
            paymentFrequency: "Monthly",
            isPetsAllowed: true,
            isParkingIncluded: true,
            isFurnished: false,
            isServiced: false,
            photoUrls: [],
            amenities: "",
            highlights: "",
            beds: 1,
            baths: 1,
            squareFeet: 100,
            totalUnits: 1,
            neighborhood: "",
            listingMode: "LongTerm",
            nightlyPrice: undefined,
            minNights: 1,
            maxNights: 30,
            cleaningFee: undefined,
            cautionDeposit: undefined,
            instantBook: false,
            checkInTime: "14:00",
            checkOutTime: "11:00",
            houseRules: "",
            cancellationPolicy: undefined,
            address: "",
            city: "Lagos",
            state: "Lagos",
            country: "Nigeria",
            postalCode: "",
        }
    });

    const handleGenerateDescription = async () => {
        const values = form.getValues();
        try {
            const result = await generateDescription({
                name: values.name,
                propertyType: values.propertyType,
                beds: values.beds,
                baths: values.baths,
                squareFeet: values.squareFeet,
                amenities: values.amenities,
                neighborhood: values.neighborhood,
                city: values.city,
                isFurnished: values.isFurnished,
                isServiced: values.isServiced,
            }).unwrap();
            if (result.description) {
                form.setValue("description", result.description);
            }
        } catch {}
    };

    const handleSuggestPrice = async () => {
        const values = form.getValues();
        try {
            const result = await suggestPrice({
                propertyType: values.propertyType,
                beds: values.beds,
                baths: values.baths,
                squareFeet: values.squareFeet,
                neighborhood: values.neighborhood,
                isFurnished: values.isFurnished,
                isServiced: values.isServiced,
                amenities: values.amenities ? values.amenities.split(",").map((a: string) => a.trim()) : [],
            }).unwrap();
            setPriceSuggestion(result);
        } catch {}
    };

    const onSubmit = async (data: PropertyFormData) => {
        if (!authUser?.cognitoInfo?.userId) {
            throw new Error("No manager ID found");
        }

        const formData = new FormData();

        Object.entries(data).forEach(([key, value]) => {
            if (value === undefined || value === null) return;
            if (key === "photoUrls") {
                const files = value as File[];

                files.forEach((file: File) => {
                    formData.append("photos", file);
                });
            } else if (Array.isArray(value)) {
                formData.append(key, JSON.stringify(value));
            } else {
                formData.append(key, value.toString());
            }
        });

        formData.append("managerCognitoId", authUser.cognitoInfo.userId);

        if (coordinatesRef.current) {
            formData.append("latitude", coordinatesRef.current.lat.toString());
            formData.append("longitude", coordinatesRef.current.lng.toString());
        }

        try {
            await createProperty(formData).unwrap();
        } catch (err: any) {
            // Some rules only the server can enforce — an unsupported tour host,
            // an address that wouldn't geocode. Without this the form navigated
            // away on failure and the listing silently never existed.
            toast.error(err?.data?.message || "Couldn't create the listing. Please try again.");
            return;
        }

        const userRole = authUser.userRole?.toLowerCase();
        router.push(userRole === "landlord" ? "/landlords/properties" : "/managers/properties");
    };

    const watchListingMode = form.watch("listingMode");
    const isShortlet = watchListingMode === "Shortlet" || watchListingMode === "Both";
    const selectedCity = form.watch("city");
    // Landlord listings are managed by Havyn, which charges the full 10% agency
    // fee automatically. Only independent agents set their own agency rate.
    const isLandlord = authUser?.userRole?.toLowerCase() === "landlord";

    useEffect(() => {
        if (selectedCity && NIGERIAN_CITIES[selectedCity]) {
            form.setValue("state", NIGERIAN_CITIES[selectedCity].state);
            form.setValue("neighborhood", "");
        }
    }, [selectedCity]); // eslint-disable-line react-hooks/exhaustive-deps

    const neighborhoodOptions = selectedCity && NIGERIAN_CITIES[selectedCity]
        ? Object.entries(NIGERIAN_CITIES[selectedCity].zones).flatMap(([zone, areas]) =>
            areas.map((area) => ({ value: area, label: `${area} (${zone})` }))
        )
        : [];

    const verificationTier = (authUser?.userInfo as any)?.verificationTier;
    const isProfileIncomplete = !verificationTier || verificationTier === "unverified";

    if (isProfileIncomplete) {
        return (
            <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
                <Header
                    title="Add New Property"
                    subTitle="Create a new property listing with detailed information"
                />
                <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-12 text-center space-y-4">
                    <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-950/30 flex items-center justify-center mx-auto">
                        <ShieldAlert className="w-7 h-7 text-red-500" />
                    </div>
                    <h3 className="font-semibold text-foreground text-lg">Complete Your Profile</h3>
                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                        You need to complete your profile before creating property listings. Please ensure your name, email, and phone number are filled in.
                    </p>
                    <Link
                        href={authUser?.userRole?.toLowerCase() === "landlord" ? "/landlords/settings" : "/managers/settings"}
                        className="inline-block bg-primary-700 text-white px-6 py-2.5 rounded-lg hover:bg-primary-800 transition-colors text-sm font-medium"
                    >
                        Go to Settings
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
            <Header
                title="Add New Property"
                subTitle="Create a new property listing with detailed information"
            />

            <div className="bg-card rounded-2xl border border-border/50 shadow-sm">
                <Form {...form}>
                    <form
                        onSubmit={form.handleSubmit(onSubmit)}
                        className="divide-y divide-border/50"
                    >
                        {/* Basic Information */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Basic Information</h2>

                            <CustomFormField name="name" label="Property Name" />

                            <div className="space-y-2">
                                <CustomFormField
                                    name="description"
                                    label="Description"
                                    type="textarea"
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="rounded-xl text-sm"
                                    onClick={handleGenerateDescription}
                                    disabled={generating || !form.getValues("name")}
                                >
                                    {generating ? (
                                        <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                    ) : (
                                        <Sparkles className="w-4 h-4 mr-1.5 text-amber-500" />
                                    )}
                                    {generating ? "Generating..." : "AI Generate Description"}
                                </Button>
                            </div>
                        </div>

                        {/* Pricing */}
                        <div className="p-6 space-y-4">
                            <div className="flex items-center justify-between">
                                <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pricing</h2>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="rounded-xl text-sm"
                                    onClick={handleSuggestPrice}
                                    disabled={suggestingPrice || !form.getValues("neighborhood")}
                                >
                                    {suggestingPrice ? (
                                        <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                    ) : (
                                        <TrendingUp className="w-4 h-4 mr-1.5 text-emerald-500" />
                                    )}
                                    {suggestingPrice ? "Analyzing..." : "AI Suggest Price"}
                                </Button>
                            </div>

                            {priceSuggestion && (
                                <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 space-y-3">
                                    <div className="grid grid-cols-3 gap-3">
                                        <button
                                            type="button"
                                            className="text-center p-3 rounded-lg bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors cursor-pointer"
                                            onClick={() => form.setValue("pricePerMonth", priceSuggestion.low)}
                                        >
                                            <p className="text-[10px] font-medium text-muted-foreground uppercase">Low</p>
                                            <p className="text-sm font-bold text-foreground">{formatNaira(priceSuggestion.low)}</p>
                                        </button>
                                        <button
                                            type="button"
                                            className="text-center p-3 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 border-2 border-emerald-400 dark:border-emerald-600 hover:border-emerald-500 transition-colors cursor-pointer"
                                            onClick={() => form.setValue("pricePerMonth", priceSuggestion.mid)}
                                        >
                                            <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 uppercase">Recommended</p>
                                            <p className="text-sm font-bold text-foreground">{formatNaira(priceSuggestion.mid)}</p>
                                        </button>
                                        <button
                                            type="button"
                                            className="text-center p-3 rounded-lg bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors cursor-pointer"
                                            onClick={() => form.setValue("pricePerMonth", priceSuggestion.high)}
                                        >
                                            <p className="text-[10px] font-medium text-muted-foreground uppercase">High</p>
                                            <p className="text-sm font-bold text-foreground">{formatNaira(priceSuggestion.high)}</p>
                                        </button>
                                    </div>
                                    <p className="text-xs text-emerald-700 dark:text-emerald-400">{priceSuggestion.reasoning}</p>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <CustomFormField
                                    name="pricePerMonth"
                                    label="Monthly Rent (₦)"
                                    type="number"
                                />

                                <CustomFormField
                                    name="pricePerAnnum"
                                    label="Annual Rent (₦, optional)"
                                    type="number"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <CustomFormField
                                    name="securityDeposit"
                                    label="Security Deposit (₦)"
                                    type="number"
                                />

                                {!isLandlord && (
                                    <CustomFormField
                                        name="agencyFeePct"
                                        label="Agency Fee (% of annual rent, default 10%, max 10%)"
                                        type="number"
                                    />
                                )}
                            </div>

                            <CustomFormField
                                name="serviceFee"
                                label="Service Charge (₦, optional)"
                                type="number"
                            />

                            {/* Platform-controlled fees — not set per listing */}
                            <div className="rounded-lg border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
                                <p className="font-medium text-foreground">Platform-set fees (applied automatically)</p>
                                <p>• Verification fee: a flat ₦10,000 paid by the applicant (non-refundable, covers identity checks).</p>
                                <p>• Legal/agreement fee: 10% of annual rent.</p>
                                {isLandlord ? (
                                    <p>• Agency fee: 10% of annual rent, managed by Havyn on your behalf.</p>
                                ) : (
                                    <p>• Agency fee: the percentage you set above (defaults to 10% if left blank), capped at 10% of annual rent. Enter 0 to waive it.</p>
                                )}
                            </div>

                            <CustomFormField
                                name="paymentFrequency"
                                label="Rent Payment Frequency"
                                type="select"
                                options={[
                                    { value: "Monthly", label: "Monthly" },
                                    { value: "Quarterly", label: "Quarterly" },
                                    { value: "Biannually", label: "Biannually (Every 6 Months)" },
                                    { value: "Annually", label: "Annually" },
                                ]}
                            />

                            {(() => {
                                const freq = form.watch("paymentFrequency");
                                const monthly = Number(form.watch("pricePerMonth")) || 0;
                                const annual = Number(form.watch("pricePerAnnum")) || 0;
                                const multiplier = freq === "Quarterly" ? 3 : freq === "Biannually" ? 6 : freq === "Annually" ? 12 : 1;
                                const periodAmount = freq === "Annually" && annual > 0 ? annual : monthly * multiplier;
                                const periodLabel = freq === "Quarterly" ? "quarter" : freq === "Biannually" ? "6 months" : freq === "Annually" ? "year" : "month";
                                if (!periodAmount) return null;
                                return (
                                    <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30 p-3 text-xs text-blue-800 dark:text-blue-300">
                                        <span className="font-medium">Tenant is billed {formatNaira(periodAmount)} per {periodLabel}.</span>
                                        {freq !== "Monthly" && (
                                            <> That&apos;s {formatNaira(monthly)}/month × {multiplier}
                                            {freq === "Annually" && annual > 0 ? " (using your annual rent)" : ""}. </>
                                        )}{" "}
                                        This full period&apos;s rent — plus the deposit and any fees — is collected up front at move-in.
                                    </div>
                                );
                            })()}
                        </div>

                        {/* Property Details */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Property Details</h2>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <CustomFormField
                                    name="beds"
                                    label="Bedrooms"
                                    type="number"
                                />

                                <CustomFormField
                                    name="baths"
                                    label="Bathrooms"
                                    type="number"
                                />

                                <CustomFormField
                                    name="squareFeet"
                                    label="Area (sqm)"
                                    type="number"
                                />
                            </div>

                            <CustomFormField
                                name="propertyType"
                                label="Property Type"
                                type="select"
                                options={Object.keys(PropertyTypeEnum).map((type) => ({
                                    value: type,
                                    label: PropertyTypeLabels[type as keyof typeof PropertyTypeLabels] || type
                                }))}
                            />

                            <CustomFormField
                                name="totalUnits"
                                label="Total Units (for multi-unit properties)"
                                type="number"
                            />

                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <CustomFormField
                                    name="isPetsAllowed"
                                    label="Pets Allowed"
                                    type="switch"
                                />

                                <CustomFormField
                                    name="isParkingIncluded"
                                    label="Parking Included"
                                    type="switch"
                                />

                                <CustomFormField
                                    name="isFurnished"
                                    label="Furnished"
                                    type="switch"
                                />

                                <CustomFormField
                                    name="isServiced"
                                    label="Serviced"
                                    type="switch"
                                />
                            </div>
                        </div>

                        {/* Listing Mode */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Listing Mode</h2>

                            <CustomFormField
                                name="listingMode"
                                label="How will this property be listed?"
                                type="select"
                                options={[
                                    { value: "LongTerm", label: "Long-Term Rental" },
                                    { value: "Shortlet", label: "Shortlet (Short Stay)" },
                                    { value: "Both", label: "Both (Long-Term & Shortlet)" },
                                ]}
                            />

                            {isShortlet && (
                                <div className="space-y-4 bg-muted/50 rounded-xl p-4 border border-border/50">
                                    <p className="text-xs text-muted-foreground font-medium">Shortlet Pricing & Rules</p>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <CustomFormField
                                            name="nightlyPrice"
                                            label="Nightly Price (₦)"
                                            type="number"
                                        />
                                        <CustomFormField
                                            name="cleaningFee"
                                            label="Cleaning Fee (₦)"
                                            type="number"
                                        />
                                        <CustomFormField
                                            name="cautionDeposit"
                                            label="Caution Deposit (₦)"
                                            type="number"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <CustomFormField
                                            name="minNights"
                                            label="Minimum Nights"
                                            type="number"
                                        />
                                        <CustomFormField
                                            name="maxNights"
                                            label="Maximum Nights"
                                            type="number"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <CustomFormField
                                            name="checkInTime"
                                            label="Check-in Time"
                                            type="select"
                                            options={[
                                                { value: "12:00", label: "12:00 PM" },
                                                { value: "13:00", label: "1:00 PM" },
                                                { value: "14:00", label: "2:00 PM" },
                                                { value: "15:00", label: "3:00 PM" },
                                                { value: "16:00", label: "4:00 PM" },
                                            ]}
                                        />
                                        <CustomFormField
                                            name="checkOutTime"
                                            label="Check-out Time"
                                            type="select"
                                            options={[
                                                { value: "10:00", label: "10:00 AM" },
                                                { value: "11:00", label: "11:00 AM" },
                                                { value: "12:00", label: "12:00 PM" },
                                            ]}
                                        />
                                    </div>

                                    <CustomFormField
                                        name="cancellationPolicy"
                                        label="Cancellation Policy"
                                        type="select"
                                        options={[
                                            { value: "Flexible", label: "Flexible — Full refund 24hrs before" },
                                            { value: "Moderate", label: "Moderate — Full refund 5+ days before" },
                                            { value: "Strict", label: "Strict — Full refund 14+ days before" },
                                            { value: "NonRefundable", label: "Non-Refundable" },
                                        ]}
                                    />

                                    <CustomFormField
                                        name="houseRules"
                                        label="House Rules"
                                        type="textarea"
                                        placeholder="e.g. No smoking, no parties, quiet hours after 10pm..."
                                    />

                                    <CustomFormField
                                        name="instantBook"
                                        label="Instant Book (guests can book without approval)"
                                        type="switch"
                                    />
                                </div>
                            )}
                        </div>

                        {/* Amenities and Highlights */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Amenities & Highlights</h2>

                            <CustomFormField
                                name="amenities"
                                label="Amenities"
                                type="multi-select"
                                options={Object.keys(AmenityEnum).map((amenity) => ({
                                    value: amenity,
                                    label: AmenityLabels[amenity as keyof typeof AmenityLabels] || amenity
                                }))}
                            />

                            <CustomFormField
                                name="highlights"
                                label="Highlights"
                                type="multi-select"
                                options={Object.keys(HighlightEnum).map((highlight) => ({
                                    value: highlight,
                                    label: HighlightLabels[highlight as keyof typeof HighlightLabels] || highlight
                                }))}
                            />
                        </div>

                        {/* Photos */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Photos</h2>

                            <CustomFormField
                                name="photoUrls"
                                label="Upload Photos"
                                type="file"
                                accept="image/*"
                            />
                        </div>

                        {/* Tours */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tours</h2>

                            <CustomFormField
                                name="videoTourUrl"
                                label="Video Tour URL (YouTube or Vimeo, optional)"
                                placeholder="https://www.youtube.com/watch?v=..."
                            />

                            <CustomFormField
                                name="virtualTourUrl"
                                label="360° Tour URL (optional)"
                                placeholder="https://kuula.co/share/..."
                            />
                            <p className="text-xs text-muted-foreground -mt-2">
                                Paste the share link from Kuula, Matterport, Momento360, Theta360,
                                Roundme, EyeSpy360, Cupix or iGuide. Listings with a walkthrough get
                                noticeably more enquiries.
                            </p>
                        </div>

                        {/* Location */}
                        <div className="p-6 space-y-4">
                            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Location</h2>

                            <CustomFormField
                                name="city"
                                label="State"
                                type="select"
                                options={ALL_CITIES.map((c) => ({ value: c, label: NIGERIAN_CITIES[c]?.state || c }))}
                            />

                            <CustomFormField
                                name="neighborhood"
                                label="City / Area"
                                type="select"
                                options={neighborhoodOptions}
                            />

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium text-foreground">Address</label>
                                <AddressAutocomplete
                                    value={form.watch("address")}
                                    onChange={(val) => form.setValue("address", val)}
                                    onSelect={(details) => {
                                        form.setValue("address", details.address || details.formattedAddress);
                                        if (details.city) form.setValue("city", details.city);
                                        if (details.state) form.setValue("state", details.state);
                                        if (details.country) form.setValue("country", details.country);
                                        if (details.postalCode) form.setValue("postalCode", details.postalCode);
                                        if (details.latitude && details.longitude) {
                                            coordinatesRef.current = { lat: details.latitude, lng: details.longitude };
                                        }
                                    }}
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <CustomFormField name="state" label="State" className="w-full" />
                                <CustomFormField name="postalCode" label="Postal Code" className="w-full" />
                            </div>

                            <CustomFormField name="country" label="Country" />
                        </div>

                        {/* Submit */}
                        <div className="p-6">
                            <Button
                                type="submit"
                                className="bg-primary-700 text-white w-full rounded-xl hover:bg-primary-800 h-12 text-base font-semibold"
                            >
                                Create Property
                            </Button>
                        </div>
                    </form>
                </Form>
            </div>
        </div>
    );
}

export default NewProperty;
