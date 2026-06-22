import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AmenityIcons, AmenityLabels, HighlightIcons, HighlightLabels } from "@/lib/constants";
import { formatEnumString, formatNaira } from "@/lib/utils";
import { useGetPropertyQuery } from "@/state/api";
import { HelpCircle, LucideIcon } from "lucide-react";

const PropertyDetails = ({ propertyId }: PropertyDetailsProps) => {
    const { data: property, isError, isLoading } = useGetPropertyQuery(propertyId);

    if (isLoading) return (
        <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
    );

    if(isError || !property) {
        return <div className="text-center py-20 text-muted-foreground">Property not found</div>
    };

    return (
        <div className="space-y-10">
            {/* Amenities */}
            <div>
                <h2 className="text-lg font-semibold text-foreground mb-4">Amenities</h2>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {property.amenities.map((amenity: string) => {
                        const Icon: LucideIcon = (AmenityIcons as Record<string, LucideIcon>)[amenity] || HelpCircle;

                        return (
                            <div
                                key={amenity}
                                className="flex items-center gap-3 p-4 bg-muted rounded-xl"
                            >
                                <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center flex-shrink-0">
                                    <Icon className="w-5 h-5 text-primary-700" />
                                </div>
                                <span className="text-sm text-foreground font-medium">
                                    {AmenityLabels[amenity as keyof typeof AmenityLabels] || formatEnumString(amenity)}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Highlights */}
            <div>
                <h2 className="text-lg font-semibold text-foreground mb-4">Highlights</h2>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {property.highlights.map((highlight: string) => {
                        const Icon: LucideIcon = (HighlightIcons as Record<string, LucideIcon>)[highlight] || HelpCircle;

                        return (
                            <div
                                key={highlight}
                                className="flex items-center gap-3 p-4 bg-primary-50 rounded-xl"
                            >
                                <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center flex-shrink-0">
                                    <Icon className="w-5 h-5 text-primary-700" />
                                </div>
                                <span className="text-sm text-primary-700 font-medium">
                                    {HighlightLabels[highlight as keyof typeof HighlightLabels] || formatEnumString(highlight)}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Fees and Policies */}
            <div>
                <h2 className="text-lg font-semibold text-foreground mb-2">Fees & Policies</h2>
                <p className="text-sm text-muted-foreground mb-5">
                    Based on community-supplied data. May exclude additional fees and utilities.
                </p>

                <Tabs defaultValue="required-fees">
                    <TabsList className="grid w-full max-w-md grid-cols-3 rounded-xl bg-muted p-1">
                        <TabsTrigger value="required-fees" className="rounded-lg text-sm">Fees</TabsTrigger>
                        <TabsTrigger value="pets" className="rounded-lg text-sm">Pets</TabsTrigger>
                        <TabsTrigger value="parking" className="rounded-lg text-sm">Parking</TabsTrigger>
                    </TabsList>

                    <TabsContent value="required-fees" className="mt-4">
                        {(() => {
                            // Agency & legal fees are percentages of ANNUAL rent. Surface both
                            // the percentage basis and the naira amount so tenants can scrutinise
                            // exactly what they're paying. Landlord listings carry no stored naira
                            // agency fee (computed at move-in), so derive it from the percentage.
                            const annualRent = property.pricePerAnnum ?? property.pricePerMonth * 12;
                            const rawAgencyPct = (property as any).agencyFeePct as number | null | undefined;
                            // Unset agency rate defaults to the platform-standard 10%; an
                            // explicit 0 means the agent waived it.
                            const agencyPct = rawAgencyPct == null ? 10 : rawAgencyPct;
                            const agencyNaira =
                                property.agencyFee ?? (agencyPct ? Math.round(annualRent * (agencyPct / 100)) : null);
                            const legalNaira = property.legalFee ?? Math.round(annualRent * 0.1);

                            return (
                                <>
                                    <div className="bg-muted rounded-xl overflow-hidden max-w-md divide-y divide-border/50">
                                        <div className="flex justify-between items-center p-4">
                                            <div>
                                                <span className="text-sm text-foreground block">Verification Fee</span>
                                                <span className="text-xs text-muted-foreground">One-time, non-refundable (identity checks)</span>
                                            </div>
                                            <span className="text-sm font-semibold text-foreground">{formatNaira(property.applicationFee)}</span>
                                        </div>
                                        <div className="flex justify-between items-center p-4">
                                            <div>
                                                <span className="text-sm text-foreground block">Security Deposit</span>
                                                <span className="text-xs text-muted-foreground">Refundable at end of tenancy</span>
                                            </div>
                                            <span className="text-sm font-semibold text-foreground">{formatNaira(property.securityDeposit)}</span>
                                        </div>
                                        {agencyNaira != null && agencyNaira > 0 && (
                                            <div className="flex justify-between items-center p-4">
                                                <div>
                                                    <span className="text-sm text-foreground block">Agency Fee</span>
                                                    <span className="text-xs text-muted-foreground">{agencyPct ?? 10}% of annual rent</span>
                                                </div>
                                                <span className="text-sm font-semibold text-foreground">{formatNaira(agencyNaira)}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between items-center p-4">
                                            <div>
                                                <span className="text-sm text-foreground block">Legal / Agreement Fee</span>
                                                <span className="text-xs text-muted-foreground">10% of annual rent</span>
                                            </div>
                                            <span className="text-sm font-semibold text-foreground">{formatNaira(legalNaira)}</span>
                                        </div>
                                        {property.serviceFee != null && property.serviceFee > 0 && (
                                            <div className="flex justify-between items-center p-4">
                                                <div>
                                                    <span className="text-sm text-foreground block">Service Charge</span>
                                                    <span className="text-xs text-muted-foreground">Facility / estate service</span>
                                                </div>
                                                <span className="text-sm font-semibold text-foreground">{formatNaira(property.serviceFee)}</span>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-3 max-w-md">
                                        Agency and legal fees are one-time charges calculated on the annual rent and
                                        paid at move-in, in addition to your first rent payment and the refundable
                                        security deposit.
                                    </p>
                                </>
                            );
                        })()}
                    </TabsContent>

                    <TabsContent value="pets" className="mt-4">
                        <div className="bg-muted rounded-xl p-4 max-w-md">
                            <p className="text-sm text-foreground">
                                Pets are <span className="font-semibold">{property.isPetsAllowed ? "allowed" : "not allowed"}</span>
                            </p>
                        </div>
                    </TabsContent>

                    <TabsContent value="parking" className="mt-4">
                        <div className="bg-muted rounded-xl p-4 max-w-md">
                            <p className="text-sm text-foreground">
                                Parking is <span className="font-semibold">{property.isParkingIncluded ? "included" : "not included"}</span>
                            </p>
                        </div>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}

export default PropertyDetails;
